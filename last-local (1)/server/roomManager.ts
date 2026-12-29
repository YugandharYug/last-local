import crypto from 'crypto';
import type { WebSocket } from 'ws';
import type {
  ChatMessage,
  CompartmentId,
  PublicPlayer,
  PublicRoomState,
  PublicRoomSummary,
  RoomSettings,
  RoomStatus,
  VoteChoice,
} from '../shared/gameTypes.ts';
import { COMPARTMENTS, DEFAULT_ROOM_SETTINGS, ROLE_META } from '../shared/gameTypes.ts';
import { cleanChatMessage, cleanRoomName, sanitizePlainText } from './profanity.ts';
import {
  addCompartmentFeed,
  addTimelineEntry,
  advanceMatchPhase,
  buildPrivatePlayerState,
  buildPublicMatchState,
  createMatch,
  finalizeMatch,
  resolveInvestigation,
} from './gameEngine.ts';
import type { InternalMatchState } from './gameEngine.ts';
import { store } from './store.ts';

interface RoomMember {
  id: string;
  nickname: string;
  avatarId: string;
  outfitId: string;
  isReady: boolean;
  connectionStatus: 'connected' | 'reconnecting' | 'disconnected' | 'offboarded';
  joinedAt: number;
  lastSeenAt: number;
  disconnectTimer: NodeJS.Timeout | null;
}

interface GameRoom {
  code: string;
  name: string;
  hostId: string;
  isPrivate: boolean;
  status: RoomStatus;
  settings: RoomSettings;
  members: Map<string, RoomMember>;
  chatMessages: ChatMessage[];
  match: InternalMatchState | null;
  createdAt: number;
  lastActionTimestamps: Map<string, number>;
  recentActionKeys: Map<string, number>;
}

const VALID_COMPARTMENTS = new Set<string>(COMPARTMENTS.map((c) => c.id));
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECONNECT_GRACE_MS = 45_000;

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += ROOM_CODE_ALPHABET[crypto.randomInt(0, ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export class RoomManager {
  private rooms = new Map<string, GameRoom>();
  private sockets = new Map<string, { ws: WebSocket; playerId: string; roomCode: string | null }>();
  private socketByPlayer = new Map<string, Set<string>>();
  private tickInterval: NodeJS.Timeout;

  constructor() {
    this.tickInterval = setInterval(() => this.onTick(), 1000);
  }

  destroy(): void {
    clearInterval(this.tickInterval);
  }

  registerSocket(socketId: string, ws: WebSocket, playerId: string): void {
    this.sockets.set(socketId, { ws, playerId, roomCode: null });
    let set = this.socketByPlayer.get(playerId);
    if (!set) {
      set = new Set();
      this.socketByPlayer.set(playerId, set);
    }
    set.add(socketId);
  }

  unregisterSocket(socketId: string): void {
    const entry = this.sockets.get(socketId);
    if (!entry) return;
    this.sockets.delete(socketId);

    const set = this.socketByPlayer.get(entry.playerId);
    if (set) {
      set.delete(socketId);
      if (set.size === 0) {
        this.socketByPlayer.delete(entry.playerId);
      }
    }

    if (entry.roomCode) {
      const stillInRoom = this.hasActiveSocketForPlayerInRoom(entry.playerId, entry.roomCode);
      if (!stillInRoom) {
        this.handleDisconnect(entry.roomCode, entry.playerId);
      }
    }
  }

  private hasActiveSocketForPlayerInRoom(playerId: string, roomCode: string): boolean {
    const set = this.socketByPlayer.get(playerId);
    if (!set) return false;
    for (const sid of set) {
      const s = this.sockets.get(sid);
      if (s && s.roomCode === roomCode) return true;
    }
    return false;
  }

  private send(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private emitToPlayer(roomCode: string, playerId: string, payload: unknown): void {
    const set = this.socketByPlayer.get(playerId);
    if (!set) return;
    for (const sid of set) {
      const s = this.sockets.get(sid);
      if (s && s.roomCode === roomCode) {
        this.send(s.ws, payload);
      }
    }
  }

  private sendError(socketId: string, message: string): void {
    const entry = this.sockets.get(socketId);
    if (!entry) return;
    this.send(entry.ws, { type: 'error', message });
  }

  private checkRateLimit(room: GameRoom, playerId: string, minGapMs = 250): boolean {
    const now = Date.now();
    const last = room.lastActionTimestamps.get(playerId) ?? 0;
    if (now - last < minGapMs) return false;
    room.lastActionTimestamps.set(playerId, now);
    return true;
  }

  private isDuplicateAction(room: GameRoom, key: string, windowMs = 600): boolean {
    const now = Date.now();
    const prev = room.recentActionKeys.get(key) ?? 0;
    if (now - prev < windowMs) return true;
    room.recentActionKeys.set(key, now);
    // Prune occasionally
    if (room.recentActionKeys.size > 200) {
      for (const [k, ts] of room.recentActionKeys.entries()) {
        if (now - ts > 10_000) room.recentActionKeys.delete(k);
      }
    }
    return false;
  }

  createRoom(
    hostId: string,
    rawName: string,
    isPrivate: boolean,
    partialSettings?: Partial<RoomSettings>
  ): { ok: true; room: PublicRoomState } | { ok: false; error: string } {
    const hostIdentity = store.getById(hostId);
    if (!hostIdentity) {
      return { ok: false, error: 'Create a passenger identity first.' };
    }

    let code = generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }

    const name = cleanRoomName(rawName) || `${hostIdentity.nickname}'s Train`;
    const mergedSettings = this.sanitizeSettings({ ...DEFAULT_ROOM_SETTINGS, ...partialSettings });

    const room: GameRoom = {
      code,
      name,
      hostId,
      isPrivate: Boolean(isPrivate),
      status: 'waiting',
      settings: mergedSettings,
      members: new Map(),
      chatMessages: [],
      match: null,
      createdAt: Date.now(),
      lastActionTimestamps: new Map(),
      recentActionKeys: new Map(),
    };

    room.members.set(hostId, {
      id: hostId,
      nickname: hostIdentity.nickname,
      avatarId: hostIdentity.avatarId,
      outfitId: hostIdentity.outfitId,
      isReady: true,
      connectionStatus: 'connected',
      joinedAt: Date.now(),
      lastSeenAt: Date.now(),
      disconnectTimer: null,
    });

    this.rooms.set(code, room);
    return { ok: true, room: this.buildPublicRoomState(room, hostId) };
  }

  private sanitizeSettings(raw: Partial<RoomSettings>): RoomSettings {
    const minPlayers = Math.max(2, Math.min(24, Math.floor(Number(raw.minPlayers) || 2)));
    const maxPlayers = Math.max(minPlayers, Math.min(24, Math.floor(Number(raw.maxPlayers) || 12)));
    const matchDurationMinutes = Math.max(4, Math.min(20, Math.floor(Number(raw.matchDurationMinutes) || 8)));
    const mode = ['normal', 'chaos', 'no_trust', 'friends'].includes(raw.mode ?? '')
      ? (raw.mode as RoomSettings['mode'])
      : 'normal';
    const difficulty = ['relaxed', 'standard', 'intense'].includes(raw.difficulty ?? '')
      ? (raw.difficulty as RoomSettings['difficulty'])
      : 'standard';

    return {
      mode,
      difficulty,
      matchDurationMinutes,
      minPlayers,
      maxPlayers,
      powerOutagesEnabled: Boolean(raw.powerOutagesEnabled ?? true),
      ticketSwappingEnabled: Boolean(raw.ticketSwappingEnabled ?? true),
      falseAccusationPenalty: Boolean(raw.falseAccusationPenalty ?? true),
      announcementBluffingEnabled: Boolean(raw.announcementBluffingEnabled ?? true),
    };
  }

  listPublicRooms(): PublicRoomSummary[] {
    return Array.from(this.rooms.values())
      .filter((r) => !r.isPrivate && r.status !== 'closed')
      .map((r) => {
        const host = r.members.get(r.hostId);
        return {
          code: r.code,
          name: r.name,
          hostName: host?.nickname ?? 'Host',
          playerCount: r.members.size,
          maxPlayers: r.settings.maxPlayers,
          minPlayers: r.settings.minPlayers,
          mode: r.settings.mode,
          status: r.status,
          isPrivate: r.isPrivate,
          createdAt: r.createdAt,
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  getRoomSummary(code: string): PublicRoomSummary | null {
    const r = this.rooms.get(code.toUpperCase());
    if (!r || r.status === 'closed') return null;
    const host = r.members.get(r.hostId);
    return {
      code: r.code,
      name: r.name,
      hostName: host?.nickname ?? 'Host',
      playerCount: r.members.size,
      maxPlayers: r.settings.maxPlayers,
      minPlayers: r.settings.minPlayers,
      mode: r.settings.mode,
      status: r.status,
      isPrivate: r.isPrivate,
      createdAt: r.createdAt,
    };
  }

  joinRoomSocket(socketId: string, rawCode: string): void {
    const entry = this.sockets.get(socketId);
    if (!entry) return;
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room || room.status === 'closed') {
      this.sendError(socketId, 'Room not found or has been closed by the host.');
      return;
    }

    const identity = store.getById(entry.playerId);
    if (!identity) {
      this.sendError(socketId, 'Session expired. Please set your nickname again.');
      return;
    }

    // Leave previous room if attached
    if (entry.roomCode && entry.roomCode !== code) {
      this.leaveRoomSocket(socketId, false);
    }

    const existing = room.members.get(entry.playerId);
    if (existing) {
      if (existing.disconnectTimer) {
        clearTimeout(existing.disconnectTimer);
        existing.disconnectTimer = null;
      }
      existing.connectionStatus = 'connected';
      existing.nickname = identity.nickname;
      existing.avatarId = identity.avatarId;
      existing.outfitId = identity.outfitId;
      existing.lastSeenAt = Date.now();
      if (room.match && room.match.players[entry.playerId]) {
        room.match.players[entry.playerId].offboarded = false;
      }
    } else {
      if (room.status === 'in_progress') {
        this.sendError(socketId, 'This train has already departed. Wait for the next journey or join another room.');
        return;
      }
      if (room.members.size >= room.settings.maxPlayers) {
        this.sendError(socketId, `This room has reached its configured limit (${room.settings.maxPlayers}).`);
        return;
      }
      room.members.set(entry.playerId, {
        id: entry.playerId,
        nickname: identity.nickname,
        avatarId: identity.avatarId,
        outfitId: identity.outfitId,
        isReady: false,
        connectionStatus: 'connected',
        joinedAt: Date.now(),
        lastSeenAt: Date.now(),
        disconnectTimer: null,
      });
      this.appendSystemChat(room, `${identity.nickname} stepped onto the platform.`);
    }

    entry.roomCode = code;
    this.broadcastRoom(room);
  }

  leaveRoomSocket(socketId: string, explicitLeave = true): void {
    const entry = this.sockets.get(socketId);
    if (!entry || !entry.roomCode) return;
    const code = entry.roomCode;
    const room = this.rooms.get(code);
    entry.roomCode = null;
    if (!room) return;

    if (explicitLeave) {
      const member = room.members.get(entry.playerId);
      if (member?.disconnectTimer) clearTimeout(member.disconnectTimer);
      if (room.status === 'waiting' || room.status === 'finished') {
        room.members.delete(entry.playerId);
        if (member) this.appendSystemChat(room, `${member.nickname} left the room.`);
        if (room.hostId === entry.playerId) {
          const nextHost = Array.from(room.members.values())[0];
          if (nextHost) {
            room.hostId = nextHost.id;
            nextHost.isReady = true;
            this.appendSystemChat(room, `${nextHost.nickname} is now the host.`);
          } else {
            this.rooms.delete(code);
            return;
          }
        }
      } else if (member && room.match) {
        member.connectionStatus = 'offboarded';
        const mp = room.match.players[entry.playerId];
        if (mp) mp.offboarded = true;
        this.appendSystemChat(room, `${member.nickname} left the moving train.`);
      }
      this.broadcastRoom(room);
    }
  }

  private handleDisconnect(code: string, playerId: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    const member = room.members.get(playerId);
    if (!member) return;

    member.connectionStatus = 'reconnecting';
    member.lastSeenAt = Date.now();
    this.broadcastRoom(room);

    if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
    member.disconnectTimer = setTimeout(() => {
      member.disconnectTimer = null;
      if (this.hasActiveSocketForPlayerInRoom(playerId, code)) return;
      if (room.status === 'waiting') {
        room.members.delete(playerId);
        this.appendSystemChat(room, `${member.nickname} timed out before boarding.`);
        if (room.hostId === playerId) {
          const nextHost = Array.from(room.members.values())[0];
          if (nextHost) {
            room.hostId = nextHost.id;
          } else {
            this.rooms.delete(code);
            return;
          }
        }
      } else {
        member.connectionStatus = 'disconnected';
        if (room.match && room.match.players[playerId]) {
          room.match.players[playerId].offboarded = true;
        }
      }
      this.broadcastRoom(room);
    }, RECONNECT_GRACE_MS);
  }

  handleClientMessage(socketId: string, rawMessage: unknown): void {
    const entry = this.sockets.get(socketId);
    if (!entry || typeof rawMessage !== 'object' || rawMessage === null) return;
    const msg = rawMessage as Record<string, unknown>;
    const type = String(msg.type ?? '');

    if (type === 'room:join' && typeof msg.roomCode === 'string') {
      this.joinRoomSocket(socketId, msg.roomCode);
      return;
    }

    if (type === 'room:leave') {
      this.leaveRoomSocket(socketId, true);
      this.send(entry.ws, { type: 'room:left' });
      return;
    }

    if (!entry.roomCode) {
      this.sendError(socketId, 'Join a room first.');
      return;
    }

    const room = this.rooms.get(entry.roomCode);
    if (!room || room.status === 'closed') {
      this.sendError(socketId, 'Room is no longer available.');
      return;
    }

    const playerId = entry.playerId;
    const member = room.members.get(playerId);
    if (!member) {
      this.sendError(socketId, 'You are not a member of this room.');
      return;
    }

    if (type === 'lobby:ready') {
      if (room.status !== 'waiting') return;
      member.isReady = Boolean(msg.ready);
      this.broadcastRoom(room);
      return;
    }

    if (type === 'lobby:update_settings') {
      if (room.hostId !== playerId || room.status !== 'waiting') {
        this.sendError(socketId, 'Only the host can change room settings before departure.');
        return;
      }
      const next = this.sanitizeSettings({
        ...room.settings,
        ...(typeof msg.settings === 'object' && msg.settings !== null ? (msg.settings as Partial<RoomSettings>) : {}),
      });
      room.settings = next;
      if (typeof msg.isPrivate === 'boolean') room.isPrivate = msg.isPrivate;
      if (typeof msg.name === 'string') {
        const cleaned = cleanRoomName(msg.name);
        if (cleaned) room.name = cleaned;
      }
      this.broadcastRoom(room);
      return;
    }

    if (type === 'lobby:kick') {
      if (room.hostId !== playerId) {
        this.sendError(socketId, 'Only the host can remove players.');
        return;
      }
      const targetId = String(msg.targetId ?? '');
      if (targetId === playerId || !room.members.has(targetId)) return;
      const target = room.members.get(targetId)!;
      if (target.disconnectTimer) clearTimeout(target.disconnectTimer);
      room.members.delete(targetId);
      if (room.match && room.match.players[targetId]) {
        room.match.players[targetId].offboarded = true;
      }
      this.emitToPlayer(room.code, targetId, { type: 'room:kicked', message: 'You were removed by the host.' });
      // Detach kicked sockets
      const kickedSockets = this.socketByPlayer.get(targetId);
      if (kickedSockets) {
        for (const sid of kickedSockets) {
          const s = this.sockets.get(sid);
          if (s && s.roomCode === room.code) s.roomCode = null;
        }
      }
      this.appendSystemChat(room, `${target.nickname} was removed from the platform.`);
      this.broadcastRoom(room);
      return;
    }

    if (type === 'lobby:close') {
      if (room.hostId !== playerId) {
        this.sendError(socketId, 'Only the host can close the room.');
        return;
      }
      room.status = 'closed';
      for (const m of room.members.values()) {
        if (m.disconnectTimer) clearTimeout(m.disconnectTimer);
        this.emitToPlayer(room.code, m.id, { type: 'room:closed', message: 'The host closed this room.' });
      }
      this.rooms.delete(room.code);
      return;
    }

    if (type === 'lobby:return') {
      if (room.hostId !== playerId || room.status !== 'finished') return;
      room.status = 'waiting';
      room.match = null;
      for (const m of room.members.values()) {
        m.isReady = m.id === room.hostId;
      }
      this.appendSystemChat(room, 'Returned to platform lobby. Adjust settings or board the next train.');
      this.broadcastRoom(room);
      return;
    }

    if (type === 'match:start') {
      if (room.hostId !== playerId) {
        this.sendError(socketId, 'Only the host can start the journey.');
        return;
      }
      if (room.status !== 'waiting') return;
      const validMembers = Array.from(room.members.values()).filter((m) => m.connectionStatus !== 'offboarded');
      if (validMembers.length < room.settings.minPlayers) {
        this.sendError(socketId, `Need at least ${room.settings.minPlayers} passengers to depart.`);
        return;
      }
      room.status = 'in_progress';
      room.chatMessages = [];
      room.match = createMatch(
        room.code,
        room.name,
        room.settings,
        validMembers.map((m) => ({
          id: m.id,
          nickname: m.nickname,
          avatarId: m.avatarId,
          outfitId: m.outfitId,
        }))
      );
      this.appendSystemChat(room, `Last Local ${room.match.route.trainNumber} is now boarding. Secret roles assigned privately.`);
      this.broadcastRoom(room);
      return;
    }

    if (type === 'chat:send') {
      if (!this.checkRateLimit(room, playerId, 350)) return;
      const scope = msg.scope === 'compartment' ? 'compartment' : 'train';
      const cleaned = cleanChatMessage(String(msg.text ?? ''));
      if (!cleaned) return;
      const isReaction = Boolean(msg.isReaction);

      const mp = room.match?.players[playerId];
      if (scope === 'compartment' && (!room.match || !mp)) return;

      const chatMsg: ChatMessage = {
        id: `msg_${crypto.randomBytes(5).toString('hex')}`,
        scope,
        compartment: scope === 'compartment' ? mp?.compartment : undefined,
        senderId: playerId,
        senderName: member.nickname,
        text: cleaned,
        createdAt: Date.now(),
        isReaction,
      };
      room.chatMessages.push(chatMsg);
      if (room.chatMessages.length > 120) {
        room.chatMessages = room.chatMessages.slice(-120);
      }
      this.broadcastRoom(room);
      return;
    }

    // All remaining actions require an active match
    if (!room.match || room.status !== 'in_progress') {
      this.sendError(socketId, 'No active journey in progress.');
      return;
    }

    this.handleMatchAction(socketId, room, room.match, playerId, type, msg);
  }

  private handleMatchAction(
    socketId: string,
    room: GameRoom,
    match: InternalMatchState,
    playerId: string,
    type: string,
    msg: Record<string, unknown>
  ): void {
    const actor = match.players[playerId];
    if (!actor || actor.offboarded) {
      this.sendError(socketId, 'You are not active in this match.');
      return;
    }

    if (!this.checkRateLimit(room, playerId, 200)) return;
    if (type === 'action:move') {
      const targetComp = String(msg.compartment ?? '');
      if (!VALID_COMPARTMENTS.has(targetComp)) return;
      const compId = targetComp as CompartmentId;
      if (actor.compartment === compId) return;
      const oldName = COMPARTMENTS.find((c) => c.id === actor.compartment)?.shortName ?? 'coach';
      const newName = COMPARTMENTS.find((c) => c.id === compId)?.name ?? 'coach';
      actor.compartment = compId;
      actor.visitedCompartments.add(compId);
      if (!match.powerOutageActive) {
        addCompartmentFeed(match, compId, `${actor.nickname} entered from ${oldName}.`);
      } else {
        addCompartmentFeed(match, compId, `Someone slipped quietly into ${newName} during the blackout.`);
      }
      actor.compartmentFeed.unshift({
        id: `cf_${crypto.randomBytes(4).toString('hex')}`,
        text: `You moved into ${newName}.`,
        createdAt: Date.now(),
      });
      this.broadcastRoom(room);
      return;
    }

    if (type === 'action:note') {
      const note = sanitizePlainText(String(msg.text ?? ''), 120);
      if (!note) return;
      actor.personalNotes.unshift(note);
      if (actor.personalNotes.length > 12) actor.personalNotes = actor.personalNotes.slice(0, 12);
      this.emitPrivate(room, playerId);
      return;
    }

    if (type === 'action:claim_luggage') {
      if (match.activeEvent?.type !== 'lost_luggage' || match.activeEvent.data.claimedByName) {
        this.sendError(socketId, 'No unclaimed luggage is currently available.');
        return;
      }
      if (actor.compartment !== 'luggage') {
        this.sendError(socketId, 'Move to the Luggage Van (LV-2) to claim the lost item.');
        return;
      }
      const secret = match.activeEventLuggageSecret;
      if (!secret) return;
      actor.luggageItem = { name: secret.name, clueText: secret.clueText };
      actor.privateClues.unshift({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: `${secret.name}: ${secret.clueText}`,
        source: 'Lost Luggage',
        compartment: 'luggage',
        createdAt: Date.now(),
      });
      match.activeEvent.data.claimedByName = actor.nickname;
      addTimelineEntry(match, `${actor.nickname} claimed the lost ${secret.name} in the Luggage Van.`);
      this.appendSystemChat(room, `${actor.nickname} claimed the lost ${secret.name} in the Luggage Van.`);
      this.broadcastRoom(room);
      return;
    }

    if (type === 'action:emergency_vote') {
      if (match.activeEvent?.type !== 'emergency_stop') return;
      const choice = msg.choice === 'investigate' ? 'investigate' : 'continue';
      match.emergencyVotes[playerId] = choice;
      this.broadcastRoom(room);
      return;
    }

    if (type === 'action:share_clue') {
      const clueId = String(msg.clueId ?? '');
      const clue = actor.privateClues.find((c) => c.id === clueId);
      if (!clue || clue.shared) {
        this.sendError(socketId, 'That clue cannot be shared right now.');
        return;
      }
      clue.shared = true;
      actor.cluesShared += 1;
      match.publicClues.unshift({
        id: `pub_${crypto.randomBytes(4).toString('hex')}`,
        text: clue.text,
        sharedBy: actor.nickname,
        createdAt: Date.now(),
      });
      addTimelineEntry(match, `${actor.nickname} shared a clue: "${clue.text}"`);
      this.appendSystemChat(room, `${actor.nickname} shared a clue publicly.`);
      this.broadcastRoom(room);
      return;
    }

    if (type === 'action:offer_trade') {
      const toId = String(msg.targetId ?? '');
      const clueId = String(msg.clueId ?? '');
      const target = match.players[toId];
      const clue = actor.privateClues.find((c) => c.id === clueId);
      if (!target || target.playerId === playerId || !clue) {
        this.sendError(socketId, 'Select a valid passenger and private clue to offer.');
        return;
      }
      const dupKey = `trade:${playerId}:${toId}:${clueId}`;
      if (this.isDuplicateAction(room, dupKey, 3000)) return;
      match.trades.push({
        id: `trd_${crypto.randomBytes(4).toString('hex')}`,
        fromId: playerId,
        fromName: actor.nickname,
        toId,
        toName: target.nickname,
        clueId,
        clueText: clue.text,
        createdAt: Date.now(),
      });
      actor.compartmentFeed.unshift({
        id: `cf_${crypto.randomBytes(4).toString('hex')}`,
        text: `Trade offer sent to ${target.nickname}.`,
        createdAt: Date.now(),
      });
      this.emitPrivate(room, playerId);
      this.emitPrivate(room, toId);
      return;
    }

    if (type === 'action:respond_trade') {
      const tradeId = String(msg.tradeId ?? '');
      const accept = Boolean(msg.accept);
      const idx = match.trades.findIndex((t) => t.id === tradeId && t.toId === playerId);
      if (idx === -1) return;
      const trade = match.trades[idx];
      match.trades.splice(idx, 1);
      if (accept) {
        actor.privateClues.unshift({
          id: `clu_${crypto.randomBytes(4).toString('hex')}`,
          text: `(From ${trade.fromName}) ${trade.clueText}`,
          source: 'Clue Trade',
          createdAt: Date.now(),
        });
        const giverClue = actor.privateClues.find((c) => c.id !== actor.privateClues[0]?.id && !c.shared);
        const sender = match.players[trade.fromId];
        if (giverClue && sender) {
          sender.privateClues.unshift({
            id: `clu_${crypto.randomBytes(4).toString('hex')}`,
            text: `(From ${actor.nickname}) ${giverClue.text}`,
            source: 'Clue Trade',
            createdAt: Date.now(),
          });
        }
        this.emitPrivate(room, trade.fromId);
      }
      this.emitPrivate(room, playerId);
      return;
    }

    if (type === 'action:ability') {
      if (match.phase === 'boarding' || match.phase === 'final_destination') {
        this.sendError(socketId, 'Wait until the train departs to use your ability.');
        return;
      }
      if (actor.abilityChargesLeft <= 0) {
        this.sendError(socketId, 'No ability charges remaining.');
        return;
      }
      this.handleAbility(socketId, room, match, actor.playerId, msg);
      return;
    }

    if (type === 'action:warn') {
      if (actor.role !== 'conductor') {
        this.sendError(socketId, 'Only the Ticket Conductor can issue official warnings.');
        return;
      }
      const targetId = String(msg.targetId ?? '');
      const target = match.players[targetId];
      if (!target || target.playerId === playerId) return;
      if (this.isDuplicateAction(room, `warn:${playerId}:${targetId}`, 4000)) return;
      target.warnings += 1;
      const text = `Conductor ${actor.nickname} issued an official warning to ${target.nickname}.`;
      addTimelineEntry(match, text);
      this.appendSystemChat(room, text);
      this.broadcastRoom(room);
      return;
    }

    if (type === 'investigation:accuse') {
      if (match.phase === 'boarding' || match.phase === 'final_destination') {
        this.sendError(socketId, 'Accusations open once the journey begins.');
        return;
      }
      if (match.activeInvestigation && !match.activeInvestigation.resolved) {
        this.sendError(socketId, 'An investigation is already underway.');
        return;
      }
      if (actor.accusationsLeft <= 0) {
        this.sendError(socketId, 'You have no accusation tokens left.');
        return;
      }
      const targetId = String(msg.targetId ?? '');
      const reason = cleanChatMessage(String(msg.reason ?? '')) || 'Suspicious ticket behavior.';
      const target = match.players[targetId];
      if (!target || target.playerId === playerId) {
        this.sendError(socketId, 'Choose another passenger to accuse.');
        return;
      }
      actor.accusationsLeft -= 1;
      const now = Date.now();
      match.phase = 'investigation';
      match.phaseStartedAt = now;
      match.phaseEndsAt = now + match.investigationMs;
      match.activeInvestigation = {
        id: `inv_${crypto.randomBytes(4).toString('hex')}`,
        accuserId: playerId,
        accuserName: actor.nickname,
        targetId: target.playerId,
        targetName: target.nickname,
        reason,
        defenseStatement: null,
        startedAt: now,
        endsAt: match.phaseEndsAt,
        tallies: { guilty: 0, clear: 0, abstain: 0 },
        votersCount: 0,
        resolved: false,
        votes: {},
      };
      addTimelineEntry(match, `${actor.nickname} formally accused ${target.nickname}: "${reason}"`);
      this.appendSystemChat(room, `Investigation called: ${actor.nickname} accused ${target.nickname}.`);
      this.broadcastRoom(room);
      return;
    }

    if (type === 'investigation:defend') {
      const inv = match.activeInvestigation;
      if (!inv || inv.resolved || inv.targetId !== playerId) return;
      const text = cleanChatMessage(String(msg.text ?? ''));
      if (!text) return;
      inv.defenseStatement = text;
      this.appendSystemChat(room, `${actor.nickname} responded: "${text}"`);
      this.broadcastRoom(room);
      return;
    }

    if (type === 'investigation:vote') {
      const inv = match.activeInvestigation;
      if (!inv || inv.resolved) return;
      const choice: VoteChoice = msg.choice === 'guilty' ? 'guilty' : msg.choice === 'clear' ? 'clear' : 'abstain';
      inv.votes[playerId] = choice;
      const guilty = Object.values(inv.votes).filter((v) => v === 'guilty').length;
      const clear = Object.values(inv.votes).filter((v) => v === 'clear').length;
      const abstain = Object.values(inv.votes).filter((v) => v === 'abstain').length;
      inv.tallies = { guilty, clear, abstain };
      inv.votersCount = Object.keys(inv.votes).length;

      const eligible = Object.values(match.players).filter((p) => !p.offboarded).length;
      if (inv.votersCount >= eligible) {
        resolveInvestigation(match);
        match.phase = 'journey';
        match.phaseStartedAt = Date.now();
        match.phaseEndsAt = Date.now() + match.journeySegmentMs;
      }
      this.broadcastRoom(room);
      return;
    }

    if (type === 'host:advance_phase') {
      if (room.hostId !== playerId) return;
      const outcome = advanceMatchPhase(match);
      if (outcome.completed && outcome.results) {
        this.onMatchFinished(room, match);
      }
      this.broadcastRoom(room);
    }
  }

  private handleAbility(
    socketId: string,
    room: GameRoom,
    match: InternalMatchState,
    actorId: string,
    msg: Record<string, unknown>
  ): void {
    const actor = match.players[actorId];
    if (!actor) return;
    const now = Date.now();

    if (actor.role === 'ordinary_passenger') {
      actor.abilityChargesLeft -= 1;
      const intact = actor.publicTicketDestination === actor.trueDestination;
      actor.ticketVerifiedStatus = intact ? 'intact' : 'tampered';
      const detail = intact
        ? `Your ticket stub ${actor.ticketNumber} is INTACT and stamped for ${actor.trueDestination}.`
        : `ALERT: Your public ticket reads ${actor.publicTicketDestination}, NOT your true destination (${actor.trueDestination})!`;
      actor.privateClues.unshift({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: detail,
        source: 'Ticket Verification',
        createdAt: now,
      });
      this.emitPrivate(room, actorId);
      return;
    }

    if (actor.role === 'conductor') {
      const targetId = String(msg.targetId ?? '');
      const target = match.players[targetId];
      if (!target || target.playerId === actorId) {
        this.sendError(socketId, 'Select a passenger to inspect.');
        return;
      }
      actor.abilityChargesLeft -= 1;
      actor.ticketsInspected += 1;
      const tampered = target.ticketSwapped || target.publicTicketDestination !== target.trueDestination;
      const disruptor = ROLE_META[target.role].alignment === 'disruptor';
      if (tampered || disruptor) actor.correctInspections += 1;

      const clueText = tampered
        ? `Inspection of ${target.nickname} (${target.ticketNumber}): MISMATCH detected! Stamp ink appears altered.`
        : disruptor
        ? `Inspection of ${target.nickname} (${target.ticketNumber}): Public destination matches, though serial ledger flags recent movement near ${match.route.stations[match.currentStationIndex]}.`
        : `Inspection of ${target.nickname} (${target.ticketNumber}): Clean ticket stamp matching ${target.publicTicketDestination}.`;

      actor.privateClues.unshift({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: clueText,
        source: 'Conductor Inspection',
        createdAt: now,
      });
      addTimelineEntry(match, `Conductor ${actor.nickname} inspected ${target.nickname}'s ticket.`);
      this.broadcastRoom(room);
      return;
    }

    if (actor.role === 'ticket_swapper') {
      const targetAId = String(msg.targetId ?? '');
      const targetBId = String(msg.secondaryTargetId ?? '');
      const targets = Object.values(match.players).filter((p) => p.playerId !== actorId);
      const tA = match.players[targetAId] ?? targets[0];
      const tB = match.players[targetBId] ?? targets.find((p) => p.playerId !== tA?.playerId);
      if (!tA || !tB || tA.playerId === tB.playerId) {
        this.sendError(socketId, 'Choose two different passengers to swap tickets.');
        return;
      }
      actor.abilityChargesLeft -= 1;
      actor.swapsPerformed += 1;
      match.totalSwaps += 1;

      const tempDest = tA.publicTicketDestination;
      tA.publicTicketDestination = tB.publicTicketDestination;
      tB.publicTicketDestination = tempDest;
      tA.ticketSwapped = tA.publicTicketDestination !== tA.trueDestination;
      tB.ticketSwapped = tB.publicTicketDestination !== tB.trueDestination;
      tA.ticketVerifiedStatus = 'unverified';
      tB.ticketVerifiedStatus = 'unverified';

      actor.privateClues.unshift({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: `Quiet swap succeeded: ${tA.nickname} now carries "${tA.publicTicketDestination}" and ${tB.nickname} carries "${tB.publicTicketDestination}".`,
        source: 'Ticket Swap',
        createdAt: now,
      });

      // Leave a subtle clue in the compartment
      const compName = COMPARTMENTS.find((c) => c.id === actor.compartment)?.name ?? 'the coach';
      addCompartmentFeed(match, actor.compartment, `A torn carbon ticket slip fluttered beneath the bench in ${compName}.`);
      this.broadcastRoom(room);
      return;
    }

    if (actor.role === 'secret_manipulator') {
      const customText = cleanChatMessage(String(msg.text ?? ''));
      const fakeText =
        customText ||
        `Notice: Signal inspection ahead. Passengers holding tickets for ${match.route.stations[Math.min(match.currentStationIndex + 1, match.route.stations.length - 1)]} should shift to the Luggage Van.`;
      actor.abilityChargesLeft -= 1;
      actor.announcementsManipulated += 1;
      match.tamperedAnnouncementsCount += 1;
      match.announcements.unshift({
        id: `ann_${crypto.randomBytes(4).toString('hex')}`,
        text: fakeText,
        sourceLabel: 'Train PA',
        createdAt: now,
        stationName: match.route.stations[match.currentStationIndex],
        severity: 'warning',
        isTampered: true,
        tamperedByPlayerId: actorId,
      });
      actor.privateClues.unshift({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: `Forged PA announcement broadcast: "${fakeText}"`,
        source: 'Engine Mic',
        compartment: 'engine',
        createdAt: now,
      });
      this.broadcastRoom(room);
      return;
    }

    if (actor.role === 'witness') {
      const unshared = actor.privateClues.find((c) => !c.shared);
      if (!unshared) {
        this.sendError(socketId, 'You have no unshared clues left to broadcast.');
        return;
      }
      actor.abilityChargesLeft -= 1;
      unshared.shared = true;
      actor.cluesShared += 1;
      match.publicClues.unshift({
        id: `pub_${crypto.randomBytes(4).toString('hex')}`,
        text: unshared.text,
        sharedBy: `Witness (${actor.nickname})`,
        createdAt: now,
      });
      addTimelineEntry(match, `Witness ${actor.nickname} released a verified clue.`);
      this.broadcastRoom(room);
      return;
    }

    if (actor.role === 'inspector_intern') {
      const targetId = String(msg.targetId ?? '');
      const target = match.players[targetId];
      if (!target || target.playerId === actorId) {
        this.sendError(socketId, 'Select a passenger serial to audit.');
        return;
      }
      actor.abilityChargesLeft -= 1;
      actor.ticketsInspected += 1;
      const suffix = target.ticketNumber.slice(-1);
      const isSuspicious = ROLE_META[target.role].alignment === 'disruptor' || target.ticketSwapped;
      actor.privateClues.unshift({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: `Manifest audit for ${target.nickname} (suffix -${suffix}): ${isSuspicious ? 'FLAGGED anomaly in night ledger.' : 'Matches original counter stub.'}`,
        source: 'Manifest Audit',
        compartment: 'conductor',
        createdAt: now,
      });
      this.emitPrivate(room, actorId);
      return;
    }

    if (actor.role === 'phantom_boarder') {
      actor.abilityChargesLeft -= 1;
      actor.stubsPlanted += 1;
      const stubCode = `ML-${crypto.randomInt(1000, 9999)}-X`;
      const list = match.compartmentStubs[actor.compartment] ?? [];
      list.unshift(stubCode);
      match.compartmentStubs[actor.compartment] = list.slice(0, 3);
      addCompartmentFeed(match, actor.compartment, `An unmarked torn stub (${stubCode}) appeared near the coach doorway.`);
      actor.privateClues.unshift({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: `You planted misleading stub ${stubCode} inside ${COMPARTMENTS.find((c) => c.id === actor.compartment)?.name ?? 'this coach'}.`,
        source: 'False Trail',
        compartment: actor.compartment,
        createdAt: now,
      });
      this.broadcastRoom(room);
    }
  }

  private onMatchFinished(room: GameRoom, match: InternalMatchState): void {
    room.status = 'finished';
    if (!match.results) return;

    const accurateMap: Record<string, number> = {};
    const falseMap: Record<string, number> = {};
    for (const p of Object.values(match.players)) {
      accurateMap[p.playerId] = p.accurateAccusations;
      falseMap[p.playerId] = p.falseAccusations;
    }
    store.recordMatchResults(match.results, accurateMap, falseMap);
    this.appendSystemChat(room, `Journey complete! ${match.results.headline}`);
  }

  private onTick(): void {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.status !== 'in_progress' || !room.match) continue;
      if (room.match.phase === 'final_destination') continue;

      if (now >= room.match.phaseEndsAt) {
        const outcome = advanceMatchPhase(room.match);
        if (outcome.completed && outcome.results) {
          this.onMatchFinished(room, room.match);
        }
        this.broadcastRoom(room);
      } else if (now >= room.match.matchEndsAt && room.match.phase !== 'investigation') {
        finalizeMatch(room.match);
        this.onMatchFinished(room, room.match);
        this.broadcastRoom(room);
      }
    }
  }

  private appendSystemChat(room: GameRoom, text: string): void {
    room.chatMessages.push({
      id: `sys_${crypto.randomBytes(4).toString('hex')}`,
      scope: 'train',
      senderId: null,
      senderName: 'Conductor Bell',
      text,
      createdAt: Date.now(),
      isSystem: true,
    });
    if (room.chatMessages.length > 120) {
      room.chatMessages = room.chatMessages.slice(-120);
    }
  }

  private buildPublicRoomState(room: GameRoom, viewerId?: string): PublicRoomState {
    const now = Date.now();
    const players: PublicPlayer[] = Array.from(room.members.values()).map((m) => {
      const mp = room.match?.players[m.id];
      return {
        id: m.id,
        nickname: m.nickname,
        avatarId: m.avatarId,
        outfitId: m.outfitId,
        isHost: m.id === room.hostId,
        isReady: m.isReady,
        connectionStatus: m.connectionStatus,
        compartment: mp?.compartment ?? 'general',
        publicTicketDestination: mp?.publicTicketDestination ?? 'Pending',
        ticketNumber: mp?.ticketNumber ?? '—',
        warnings: mp?.warnings ?? 0,
        suspicionVotes: room.match?.activeInvestigation?.targetId === m.id ? room.match.activeInvestigation.tallies.guilty : 0,
        hasFlaggedGuilty: mp?.flaggedGuilty ?? false,
        credibility: mp?.credibility ?? 100,
        hasLuggageItem: Boolean(mp?.luggageItem),
        joinedAt: m.joinedAt,
      };
    });

    const viewerComp = viewerId ? room.match?.players[viewerId]?.compartment : undefined;
    const filteredChat = room.chatMessages.filter((c) => {
      if (c.scope === 'train') return true;
      if (!viewerComp) return false;
      return c.compartment === viewerComp;
    });

    const eligibleCount = players.filter((p) => p.connectionStatus !== 'offboarded').length;
    const canStart = room.status === 'waiting' && eligibleCount >= room.settings.minPlayers;
    const startBlockedReason =
      room.status !== 'waiting'
        ? null
        : eligibleCount < room.settings.minPlayers
        ? `Waiting for ${room.settings.minPlayers - eligibleCount} more passenger(s) to meet the minimum (${room.settings.minPlayers}).`
        : null;

    return {
      code: room.code,
      name: room.name,
      hostId: room.hostId,
      isPrivate: room.isPrivate,
      status: room.status,
      settings: room.settings,
      players,
      chatMessages: filteredChat.slice(-60),
      match: room.match ? buildPublicMatchState(room.match, viewerId) : null,
      canStart,
      startBlockedReason,
      serverNow: now,
    };
  }

  private emitPrivate(room: GameRoom, playerId: string): void {
    if (!room.match) return;
    const priv = buildPrivatePlayerState(room.match, playerId);
    if (priv) {
      this.emitToPlayer(room.code, playerId, {
        type: 'private:state',
        privateState: priv,
      });
    }
  }

  private broadcastRoom(room: GameRoom): void {
    for (const member of room.members.values()) {
      const publicState = this.buildPublicRoomState(room, member.id);
      this.emitToPlayer(room.code, member.id, {
        type: 'room:state',
        room: publicState,
      });
      if (room.match) {
        this.emitPrivate(room, member.id);
      }
    }
  }
}

export const roomManager = new RoomManager();
