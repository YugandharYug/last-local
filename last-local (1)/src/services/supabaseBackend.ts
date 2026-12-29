import type { RealtimeChannel } from '@supabase/supabase-js';
import type {
  ChatMessage,
  CompartmentId,
  LeaderboardEntry,
  MatchHighlight,
  MatchResults,
  PlayerIdentity,
  PlayerStats,
  PrivatePlayerState,
  PublicPlayer,
  PublicRoomState,
  PublicRoomSummary,
  RoleId,
  RoomSettings,
  RoomStatus,
  VoteChoice,
} from '../../shared/gameTypes';
import { AVATAR_OPTIONS, COMPARTMENTS, DEFAULT_ROOM_SETTINGS, OUTFIT_OPTIONS, ROLE_META } from '../../shared/gameTypes';
import { supabase } from '../lib/supabase';
import {
  addBrowserCompartmentFeed,
  addBrowserTimeline,
  advanceBrowserMatchPhase,
  buildBrowserPrivateState,
  buildBrowserPublicMatch,
  createBrowserMatch,
  finalizeBrowserMatch,
  randomId,
  randomRoomCode,
  resolveBrowserInvestigation,
  type BrowserInternalMatch,
} from './supabaseGameEngine';

const GUEST_PROFILE_KEY = 'll_supabase_profile_id';
const VALID_COMPARTMENTS = new Set<string>(COMPARTMENTS.map((c) => c.id));

interface ProfileRow {
  id: string;
  auth_user_id: string | null;
  nickname: string;
  avatar: string;
  outfit: string;
  is_guest: boolean;
  matches_played: number;
  wins: number;
  losses: number;
  total_score: number;
  destinations_reached: number;
  objectives_completed: number;
  accurate_accusations: number;
  false_accusations: number;
  favorite_role: string | null;
  achievements: string[] | null;
}

interface RoomRow {
  id: string;
  room_code: string;
  room_name: string;
  host_id: string;
  is_private: boolean;
  room_status: RoomStatus;
  game_settings: Partial<RoomSettings> | null;
  created_at: string;
}

interface MemberState {
  id: string;
  nickname: string;
  avatarId: string;
  outfitId: string;
  isReady: boolean;
  connectionStatus: 'connected' | 'reconnecting' | 'disconnected' | 'offboarded';
  joinedAt: number;
}

function mapProfileRow(row: ProfileRow): PlayerIdentity {
  const stats: PlayerStats = {
    matchesPlayed: row.matches_played ?? 0,
    wins: row.wins ?? 0,
    losses: row.losses ?? 0,
    totalScore: row.total_score ?? 0,
    destinationsReached: row.destinations_reached ?? 0,
    objectivesCompleted: row.objectives_completed ?? 0,
    accurateAccusations: row.accurate_accusations ?? 0,
    falseAccusations: row.false_accusations ?? 0,
    favoriteRole: (row.favorite_role as RoleId | null) ?? null,
    roleCounts: {},
    achievements: Array.isArray(row.achievements) ? row.achievements : [],
  };
  return {
    id: row.id,
    nickname: row.nickname,
    avatarId: row.avatar || AVATAR_OPTIONS[0].id,
    outfitId: row.outfit || OUTFIT_OPTIONS[0].id,
    isGuest: Boolean(row.is_guest),
    hasAccount: Boolean(row.auth_user_id),
    unlockedAvatars: stats.matchesPlayed >= 2 || !row.is_guest ? AVATAR_OPTIONS.map((a) => a.id) : AVATAR_OPTIONS.slice(0, 6).map((a) => a.id),
    stats,
  };
}

function cleanText(raw: string, max: number): string {
  return raw.replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function formatSupabaseError(err: { code?: string; message?: string } | null): string {
  if (!err) return 'Supabase request failed.';
  if (err.code === '42P01' || err.code === 'PGRST205') {
    return 'Database tables not found. Run supabase/migrations/002_vercel_supabase_setup.sql in your Supabase SQL Editor first.';
  }
  return err.message || 'Supabase request failed.';
}

export interface RealtimeCallbacks {
  onRoomState: (room: PublicRoomState) => void;
  onPrivateState: (priv: PrivatePlayerState) => void;
  onConnectionChange: (connected: boolean) => void;
  onError: (message: string) => void;
  onRoomClosedOrKicked: (message: string) => void;
  onRoomLeft: () => void;
}

class SupabaseMultiplayerClient {
  private channel: RealtimeChannel | null = null;
  private callbacks: RealtimeCallbacks | null = null;
  private currentProfile: PlayerIdentity | null = null;
  private currentRoomRow: RoomRow | null = null;
  private members = new Map<string, MemberState>();
  private chatMessages: ChatMessage[] = [];
  private hostMatch: BrowserInternalMatch | null = null;
  private tickTimer: number | null = null;

  private getClient() {
    if (!supabase) throw new Error('Supabase is not configured.');
    return supabase;
  }

  async getMe(): Promise<{ identity: PlayerIdentity | null; history: MatchResults[] }> {
    const sb = this.getClient();
    // 1. Check active Supabase Auth session first
    const { data: sessionData } = await sb.auth.getSession();
    if (sessionData.session?.user) {
      const { data: prof } = await sb
        .from('profiles')
        .select('*')
        .eq('auth_user_id', sessionData.session.user.id)
        .maybeSingle();
      if (prof) {
        const identity = mapProfileRow(prof as ProfileRow);
        this.currentProfile = identity;
        const history = await this.getHistory(identity.id);
        return { identity, history };
      }
    }

    // 2. Fallback to saved guest profile ID
    const savedId = typeof window !== 'undefined' ? window.localStorage.getItem(GUEST_PROFILE_KEY) : null;
    if (savedId) {
      const { data: prof } = await sb.from('profiles').select('*').eq('id', savedId).maybeSingle();
      if (prof) {
        const identity = mapProfileRow(prof as ProfileRow);
        this.currentProfile = identity;
        const history = await this.getHistory(identity.id);
        return { identity, history };
      }
    }
    return { identity: null, history: [] };
  }

  private async getHistory(playerId: string): Promise<MatchResults[]> {
    const sb = this.getClient();
    const { data } = await sb
      .from('match_results')
      .select('result_data')
      .eq('player_id', playerId)
      .order('created_at', { ascending: false })
      .limit(8);
    if (!data) return [];
    return data
      .map((row) => (row as { result_data?: MatchResults }).result_data)
      .filter((r): r is MatchResults => Boolean(r && r.matchId));
  }

  async createOrUpdateGuest(payload: { nickname: string; avatarId: string; outfitId: string }): Promise<PlayerIdentity> {
    const sb = this.getClient();
    const nickname = cleanText(payload.nickname, 22);
    if (nickname.length < 2) throw new Error('Enter a nickname with at least 2 characters.');

    const existingId =
      this.currentProfile?.id ?? (typeof window !== 'undefined' ? window.localStorage.getItem(GUEST_PROFILE_KEY) : null);
    if (existingId) {
      const { data, error } = await sb
        .from('profiles')
        .update({ nickname, avatar: payload.avatarId, outfit: payload.outfitId })
        .eq('id', existingId)
        .select('*')
        .maybeSingle();
      if (!error && data) {
        const identity = mapProfileRow(data as ProfileRow);
        this.currentProfile = identity;
        return identity;
      }
    }

    const { data, error } = await sb
      .from('profiles')
      .insert({ nickname, avatar: payload.avatarId, outfit: payload.outfitId, is_guest: true })
      .select('*')
      .single();
    if (error || !data) throw new Error(formatSupabaseError(error));
    const identity = mapProfileRow(data as ProfileRow);
    this.currentProfile = identity;
    if (typeof window !== 'undefined') window.localStorage.setItem(GUEST_PROFILE_KEY, identity.id);
    return identity;
  }

  async register(payload: {
    username: string;
    password: string;
    nickname: string;
    avatarId: string;
    outfitId: string;
  }): Promise<PlayerIdentity> {
    const sb = this.getClient();
    const nickname = cleanText(payload.nickname, 22);
    const email = `${payload.username.toLowerCase()}@lastlocal.game`;
    const { data: authData, error: authErr } = await sb.auth.signUp({ email, password: payload.password });
    if (authErr || !authData.user) {
      throw new Error(authErr?.message || 'Unable to register account. Try guest pass or enable email signups in Supabase.');
    }

    const { data, error } = await sb
      .from('profiles')
      .insert({
        auth_user_id: authData.user.id,
        nickname,
        avatar: payload.avatarId,
        outfit: payload.outfitId,
        is_guest: false,
      })
      .select('*')
      .single();
    if (error || !data) throw new Error(formatSupabaseError(error));
    const identity = mapProfileRow(data as ProfileRow);
    this.currentProfile = identity;
    if (typeof window !== 'undefined') window.localStorage.setItem(GUEST_PROFILE_KEY, identity.id);
    return identity;
  }

  async login(payload: { username: string; password: string }): Promise<PlayerIdentity> {
    const sb = this.getClient();
    const email = `${payload.username.toLowerCase()}@lastlocal.game`;
    const { data: authData, error: authErr } = await sb.auth.signInWithPassword({ email, password: payload.password });
    if (authErr || !authData.user) {
      throw new Error(authErr?.message || 'Invalid username or password.');
    }
    const { data, error } = await sb
      .from('profiles')
      .select('*')
      .eq('auth_user_id', authData.user.id)
      .single();
    if (error || !data) throw new Error(formatSupabaseError(error));
    const identity = mapProfileRow(data as ProfileRow);
    this.currentProfile = identity;
    return identity;
  }

  async logout(): Promise<void> {
    this.leaveChannel();
    if (supabase) await supabase.auth.signOut().catch(() => undefined);
    this.currentProfile = null;
    if (typeof window !== 'undefined') window.localStorage.removeItem(GUEST_PROFILE_KEY);
  }

  async listRooms(): Promise<PublicRoomSummary[]> {
    const sb = this.getClient();
    const { data, error } = await sb
      .from('rooms')
      .select('id,room_code,room_name,host_id,is_private,room_status,game_settings,created_at,profiles!rooms_host_id_fkey(nickname),room_players(count)')
      .eq('is_private', false)
      .neq('room_status', 'closed')
      .order('created_at', { ascending: false })
      .limit(20);
    if (error || !data) return [];

    return data.map((row) => {
      const r = row as unknown as {
        room_code: string;
        room_name: string;
        is_private: boolean;
        room_status: RoomStatus;
        game_settings: Partial<RoomSettings> | null;
        created_at: string;
        profiles?: { nickname?: string } | null;
        room_players?: Array<{ count?: number }>;
      };
      const settings = { ...DEFAULT_ROOM_SETTINGS, ...(r.game_settings ?? {}) };
      return {
        code: r.room_code,
        name: r.room_name,
        hostName: r.profiles?.nickname ?? 'Host',
        playerCount: r.room_players?.[0]?.count ?? 1,
        maxPlayers: settings.maxPlayers,
        minPlayers: settings.minPlayers,
        mode: settings.mode,
        status: r.room_status,
        isPrivate: r.is_private,
        createdAt: new Date(r.created_at).getTime(),
      };
    });
  }

  async createRoom(
    identity: PlayerIdentity,
    payload: { name: string; isPrivate: boolean; settings: Partial<RoomSettings> }
  ): Promise<PublicRoomState> {
    const sb = this.getClient();
    const settings: RoomSettings = { ...DEFAULT_ROOM_SETTINGS, ...payload.settings };
    const code = randomRoomCode();
    const name = cleanText(payload.name, 36) || `${identity.nickname}'s Train`;

    const { data: roomData, error: roomErr } = await sb
      .from('rooms')
      .insert({
        room_code: code,
        room_name: name,
        host_id: identity.id,
        is_private: Boolean(payload.isPrivate),
        room_status: 'waiting',
        game_settings: settings,
      })
      .select('*')
      .single();
    if (roomErr || !roomData) throw new Error(formatSupabaseError(roomErr));

    const row = roomData as RoomRow;
    await sb.from('room_players').upsert({
      room_id: row.id,
      player_id: identity.id,
      ready_status: true,
      connection_status: 'connected',
    });

    this.currentProfile = identity;
    this.currentRoomRow = row;
    this.members.clear();
    this.members.set(identity.id, {
      id: identity.id,
      nickname: identity.nickname,
      avatarId: identity.avatarId,
      outfitId: identity.outfitId,
      isReady: true,
      connectionStatus: 'connected',
      joinedAt: Date.now(),
    });
    this.chatMessages = [];
    this.hostMatch = null;
    return this.buildPublicRoomState();
  }

  async joinRoom(codeRaw: string, identity: PlayerIdentity, callbacks: RealtimeCallbacks): Promise<void> {
    const sb = this.getClient();
    this.callbacks = callbacks;
    this.currentProfile = identity;
    const code = codeRaw.trim().toUpperCase();

    const { data: roomData, error } = await sb
      .from('rooms')
      .select('*')
      .eq('room_code', code)
      .neq('room_status', 'closed')
      .maybeSingle();
    if (error) {
      callbacks.onError(formatSupabaseError(error));
      return;
    }
    if (!roomData) {
      callbacks.onError('Room not found or has been closed by the host.');
      return;
    }

    const row = roomData as RoomRow;
    const settings: RoomSettings = { ...DEFAULT_ROOM_SETTINGS, ...(row.game_settings ?? {}) };

    // Upsert membership in room_players
    const { data: existingMembers } = await sb
      .from('room_players')
      .select('player_id,ready_status,connection_status,joined_at,profiles(nickname,avatar,outfit)')
      .eq('room_id', row.id);

    const alreadyIn = (existingMembers ?? []).some((m) => (m as { player_id: string }).player_id === identity.id);
    if (!alreadyIn && row.room_status === 'in_progress') {
      callbacks.onError('This train has already departed. Join another room or wait for the next journey.');
      return;
    }
    if (!alreadyIn && (existingMembers ?? []).length >= settings.maxPlayers) {
      callbacks.onError(`Room is full (${settings.maxPlayers} max).`);
      return;
    }

    await sb.from('room_players').upsert(
      {
        room_id: row.id,
        player_id: identity.id,
        ready_status: row.host_id === identity.id,
        connection_status: 'connected',
      },
      { onConflict: 'room_id,player_id' }
    );

    this.leaveChannel();
    this.currentRoomRow = row;
    this.members.clear();
    for (const m of existingMembers ?? []) {
      const mm = m as unknown as {
        player_id: string;
        ready_status: boolean;
        connection_status: MemberState['connectionStatus'];
        joined_at: string;
        profiles?: { nickname?: string; avatar?: string; outfit?: string } | null;
      };
      this.members.set(mm.player_id, {
        id: mm.player_id,
        nickname: mm.profiles?.nickname ?? 'Passenger',
        avatarId: mm.profiles?.avatar ?? AVATAR_OPTIONS[0].id,
        outfitId: mm.profiles?.outfit ?? OUTFIT_OPTIONS[0].id,
        isReady: mm.ready_status,
        connectionStatus: 'connected',
        joinedAt: new Date(mm.joined_at).getTime(),
      });
    }
    this.members.set(identity.id, {
      id: identity.id,
      nickname: identity.nickname,
      avatarId: identity.avatarId,
      outfitId: identity.outfitId,
      isReady: row.host_id === identity.id,
      connectionStatus: 'connected',
      joinedAt: Date.now(),
    });

    const isHost = row.host_id === identity.id;
    const ch = sb.channel(`room:${code}`, {
      config: { broadcast: { self: false }, presence: { key: identity.id } },
    });
    this.channel = ch;

    ch.on('broadcast', { event: 'room:state' }, ({ payload }) => {
      if (!isHost && payload?.room) {
        const incoming = payload.room as PublicRoomState;
        this.callbacks?.onRoomState(incoming);
      }
    });

    ch.on('broadcast', { event: 'private:state' }, ({ payload }) => {
      if (!isHost && payload?.targetId === identity.id && payload?.privateState) {
        this.callbacks?.onPrivateState(payload.privateState as PrivatePlayerState);
      }
    });

    ch.on('broadcast', { event: 'room:kicked' }, ({ payload }) => {
      if (payload?.targetId === identity.id) {
        this.leaveChannel();
        this.callbacks?.onRoomClosedOrKicked('You were removed by the host.');
      }
    });

    ch.on('broadcast', { event: 'room:closed' }, () => {
      this.leaveChannel();
      this.callbacks?.onRoomClosedOrKicked('The host closed this room.');
    });

    ch.on('broadcast', { event: 'client:action' }, ({ payload }) => {
      if (isHost && payload?.senderId && payload?.action) {
        this.processActionAsHost(String(payload.senderId), payload.action as Record<string, unknown>);
      }
    });

    ch.on('broadcast', { event: 'client:join_announce' }, ({ payload }) => {
      if (isHost && payload?.member) {
        const mem = payload.member as MemberState;
        this.members.set(mem.id, { ...mem, connectionStatus: 'connected' });
        this.appendSystemChat(`${mem.nickname} stepped onto the platform.`);
        this.broadcastHostState();
      }
    });

    ch.on('broadcast', { event: 'client:leave_announce' }, ({ payload }) => {
      if (isHost && payload?.playerId) {
        const pid = String(payload.playerId);
        const m = this.members.get(pid);
        if (this.currentRoomRow?.room_status === 'in_progress' && this.hostMatch?.players[pid]) {
          this.hostMatch.players[pid].offboarded = true;
          if (m) m.connectionStatus = 'offboarded';
        } else {
          this.members.delete(pid);
        }
        if (m) this.appendSystemChat(`${m.nickname} left the room.`);
        this.broadcastHostState();
      }
    });

    ch.subscribe((status) => {
      const connected = status === 'SUBSCRIBED';
      this.callbacks?.onConnectionChange(connected);
      if (connected) {
        if (isHost) {
          this.startHostTicker();
          this.callbacks?.onRoomState(this.buildPublicRoomState());
        } else {
          void ch.send({
            type: 'broadcast',
            event: 'client:join_announce',
            payload: {
              member: {
                id: identity.id,
                nickname: identity.nickname,
                avatarId: identity.avatarId,
                outfitId: identity.outfitId,
                isReady: false,
                connectionStatus: 'connected',
                joinedAt: Date.now(),
              },
            },
          });
          this.callbacks?.onRoomState(this.buildPublicRoomState());
        }
      }
    });
  }

  sendAction(action: Record<string, unknown>): void {
    const type = String(action.type ?? '');
    if (type === 'room:leave') {
      void this.leaveRoomExplicit();
      return;
    }
    if (!this.currentRoomRow || !this.currentProfile) return;
    if (this.currentRoomRow.host_id === this.currentProfile.id) {
      this.processActionAsHost(this.currentProfile.id, action);
    } else if (this.channel) {
      void this.channel.send({
        type: 'broadcast',
        event: 'client:action',
        payload: { senderId: this.currentProfile.id, action },
      });
    }
  }

  private async leaveRoomExplicit(): Promise<void> {
    const row = this.currentRoomRow;
    const prof = this.currentProfile;
    if (this.channel && prof) {
      await this.channel.send({
        type: 'broadcast',
        event: 'client:leave_announce',
        payload: { playerId: prof.id },
      }).catch(() => undefined);
    }
    if (supabase && row && prof) {
      await supabase.from('room_players').delete().eq('room_id', row.id).eq('player_id', prof.id);
    }
    this.leaveChannel();
    this.callbacks?.onRoomLeft();
  }

  leaveChannel(): void {
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.channel && supabase) {
      void supabase.removeChannel(this.channel);
    }
    this.channel = null;
    this.currentRoomRow = null;
    this.hostMatch = null;
  }

  private startHostTicker(): void {
    if (this.tickTimer !== null) window.clearInterval(this.tickTimer);
    this.tickTimer = window.setInterval(() => {
      if (!this.hostMatch || !this.currentRoomRow || this.currentRoomRow.room_status !== 'in_progress') return;
      const now = Date.now();
      if (now >= this.hostMatch.phaseEndsAt) {
        const res = advanceBrowserMatchPhase(this.hostMatch);
        if (res) void this.finishMatchAsHost(res);
        this.broadcastHostState();
      } else if (now >= this.hostMatch.matchEndsAt && this.hostMatch.phase !== 'investigation') {
        const res = finalizeBrowserMatch(this.hostMatch);
        void this.finishMatchAsHost(res);
        this.broadcastHostState();
      }
    }, 1000);
  }

  private appendSystemChat(text: string): void {
    this.chatMessages.push({
      id: randomId('sys'),
      scope: 'train',
      senderId: null,
      senderName: 'Conductor Bell',
      text,
      createdAt: Date.now(),
      isSystem: true,
    });
    if (this.chatMessages.length > 100) this.chatMessages = this.chatMessages.slice(-100);
  }

  private buildPublicRoomState(viewerId?: string): PublicRoomState {
    const row = this.currentRoomRow!;
    const settings: RoomSettings = { ...DEFAULT_ROOM_SETTINGS, ...(row.game_settings ?? {}) };
    const players: PublicPlayer[] = Array.from(this.members.values()).map((m) => {
      const mp = this.hostMatch?.players[m.id];
      return {
        id: m.id,
        nickname: m.nickname,
        avatarId: m.avatarId,
        outfitId: m.outfitId,
        isHost: m.id === row.host_id,
        isReady: m.isReady,
        connectionStatus: m.connectionStatus,
        compartment: mp?.compartment ?? 'general',
        publicTicketDestination: mp?.publicTicketDestination ?? 'Pending',
        ticketNumber: mp?.ticketNumber ?? '—',
        warnings: mp?.warnings ?? 0,
        suspicionVotes: this.hostMatch?.activeInvestigation?.targetId === m.id ? this.hostMatch.activeInvestigation.tallies.guilty : 0,
        hasFlaggedGuilty: mp?.flaggedGuilty ?? false,
        credibility: mp?.credibility ?? 100,
        hasLuggageItem: Boolean(mp?.luggageItem),
        joinedAt: m.joinedAt,
      };
    });
    const viewerComp = viewerId ? this.hostMatch?.players[viewerId]?.compartment : undefined;
    const eligible = players.filter((p) => p.connectionStatus !== 'offboarded').length;
    return {
      code: row.room_code,
      name: row.room_name,
      hostId: row.host_id,
      isPrivate: row.is_private,
      status: row.room_status,
      settings,
      players,
      chatMessages: this.chatMessages.filter((c) => c.scope === 'train' || (viewerComp && c.compartment === viewerComp)).slice(-60),
      match: this.hostMatch ? buildBrowserPublicMatch(this.hostMatch, viewerId) : null,
      canStart: row.room_status === 'waiting' && eligible >= settings.minPlayers,
      startBlockedReason:
        row.room_status !== 'waiting'
          ? null
          : eligible < settings.minPlayers
          ? `Waiting for ${settings.minPlayers - eligible} more passenger(s) to meet the minimum (${settings.minPlayers}).`
          : null,
      serverNow: Date.now(),
    };
  }

  private broadcastHostState(): void {
    const hostId = this.currentProfile?.id;
    const hostState = this.buildPublicRoomState(hostId);
    this.callbacks?.onRoomState(hostState);
    if (this.hostMatch && hostId) {
      const hostPriv = buildBrowserPrivateState(this.hostMatch, hostId);
      if (hostPriv) this.callbacks?.onPrivateState(hostPriv);
    }

    if (this.channel) {
      // Broadcast sanitized public state (zero secrets!)
      void this.channel.send({
        type: 'broadcast',
        event: 'room:state',
        payload: { room: this.buildPublicRoomState(undefined) },
      });
      if (this.hostMatch) {
        for (const pid of Object.keys(this.hostMatch.players)) {
          if (pid === hostId) continue;
          const priv = buildBrowserPrivateState(this.hostMatch, pid);
          if (priv) {
            void this.channel.send({
              type: 'broadcast',
              event: 'private:state',
              payload: { targetId: pid, privateState: priv },
            });
          }
        }
      }
    }
  }

  private processActionAsHost(actorId: string, msg: Record<string, unknown>): void {
    const row = this.currentRoomRow;
    if (!row) return;
    const type = String(msg.type ?? '');
    const member = this.members.get(actorId);
    if (!member) return;
    const settings: RoomSettings = { ...DEFAULT_ROOM_SETTINGS, ...(row.game_settings ?? {}) };

    if (type === 'lobby:ready') {
      member.isReady = Boolean(msg.ready);
      this.broadcastHostState();
      return;
    }

    if (type === 'lobby:update_settings' && actorId === row.host_id) {
      const nextSettings: RoomSettings = {
        ...settings,
        ...(typeof msg.settings === 'object' && msg.settings !== null ? (msg.settings as Partial<RoomSettings>) : {}),
      };
      row.game_settings = nextSettings;
      if (typeof msg.isPrivate === 'boolean') row.is_private = msg.isPrivate;
      void supabase?.from('rooms').update({ game_settings: nextSettings, is_private: row.is_private }).eq('id', row.id);
      this.broadcastHostState();
      return;
    }

    if (type === 'lobby:kick' && actorId === row.host_id) {
      const targetId = String(msg.targetId ?? '');
      this.members.delete(targetId);
      void supabase?.from('room_players').delete().eq('room_id', row.id).eq('player_id', targetId);
      void this.channel?.send({ type: 'broadcast', event: 'room:kicked', payload: { targetId } });
      this.broadcastHostState();
      return;
    }

    if (type === 'lobby:close' && actorId === row.host_id) {
      row.room_status = 'closed';
      void supabase?.from('rooms').update({ room_status: 'closed' }).eq('id', row.id);
      void this.channel?.send({ type: 'broadcast', event: 'room:closed', payload: {} });
      this.leaveChannel();
      this.callbacks?.onRoomClosedOrKicked('Room closed.');
      return;
    }

    if (type === 'lobby:return' && actorId === row.host_id) {
      row.room_status = 'waiting';
      this.hostMatch = null;
      for (const m of this.members.values()) m.isReady = m.id === row.host_id;
      void supabase?.from('rooms').update({ room_status: 'waiting' }).eq('id', row.id);
      this.broadcastHostState();
      return;
    }

    if (type === 'match:start' && actorId === row.host_id) {
      const valid = Array.from(this.members.values()).filter((m) => m.connectionStatus !== 'offboarded');
      if (valid.length < settings.minPlayers) {
        this.callbacks?.onError(`Need at least ${settings.minPlayers} passengers to depart.`);
        return;
      }
      row.room_status = 'in_progress';
      this.chatMessages = [];
      this.hostMatch = createBrowserMatch(row.room_code, row.room_name, settings, valid);
      void supabase?.from('rooms').update({ room_status: 'in_progress' }).eq('id', row.id);
      this.appendSystemChat(`Last Local ${this.hostMatch.route.trainNumber} is now boarding.`);
      this.broadcastHostState();
      return;
    }

    if (type === 'chat:send') {
      const text = cleanText(String(msg.text ?? ''), 220);
      if (!text) return;
      const scope = msg.scope === 'compartment' ? 'compartment' : 'train';
      const mp = this.hostMatch?.players[actorId];
      this.chatMessages.push({
        id: randomId('msg'),
        scope,
        compartment: scope === 'compartment' ? mp?.compartment : undefined,
        senderId: actorId,
        senderName: member.nickname,
        text,
        createdAt: Date.now(),
        isReaction: Boolean(msg.isReaction),
      });
      this.broadcastHostState();
      return;
    }

    const match = this.hostMatch;
    if (!match || row.room_status !== 'in_progress') return;
    const actor = match.players[actorId];
    if (!actor) return;

    if (type === 'action:move') {
      const target = String(msg.compartment ?? '');
      if (!VALID_COMPARTMENTS.has(target)) return;
      const compId = target as CompartmentId;
      actor.compartment = compId;
      if (!actor.visitedCompartments.includes(compId)) actor.visitedCompartments.push(compId);
      addBrowserCompartmentFeed(match, compId, match.powerOutageActive ? 'Someone entered in the dark.' : `${actor.nickname} entered.`);
      this.broadcastHostState();
      return;
    }

    if (type === 'action:note') {
      const note = cleanText(String(msg.text ?? ''), 120);
      if (note) actor.personalNotes.unshift(note);
      this.broadcastHostState();
      return;
    }

    if (type === 'action:claim_luggage' && match.activeEvent?.type === 'lost_luggage' && !match.activeEvent.data.claimedByName && actor.compartment === 'luggage' && match.activeEventLuggageSecret) {
      actor.luggageItem = match.activeEventLuggageSecret;
      actor.privateClues.unshift({ id: randomId('clu'), text: `${match.activeEventLuggageSecret.name}: ${match.activeEventLuggageSecret.clueText}`, source: 'Lost Luggage', createdAt: Date.now() });
      match.activeEvent.data.claimedByName = actor.nickname;
      addBrowserTimeline(match, `${actor.nickname} claimed ${match.activeEventLuggageSecret.name}.`);
      this.broadcastHostState();
      return;
    }

    if (type === 'action:emergency_vote' && match.activeEvent?.type === 'emergency_stop') {
      match.emergencyVotes[actorId] = msg.choice === 'investigate' ? 'investigate' : 'continue';
      this.broadcastHostState();
      return;
    }

    if (type === 'action:share_clue') {
      const clue = actor.privateClues.find((c) => c.id === String(msg.clueId ?? ''));
      if (clue && !clue.shared) {
        clue.shared = true;
        actor.cluesShared += 1;
        match.publicClues.unshift({ id: randomId('pub'), text: clue.text, sharedBy: actor.nickname, createdAt: Date.now() });
        addBrowserTimeline(match, `${actor.nickname} shared a clue publicly.`);
        this.broadcastHostState();
      }
      return;
    }

    if (type === 'action:offer_trade') {
      const toId = String(msg.targetId ?? '');
      const clue = actor.privateClues.find((c) => c.id === String(msg.clueId ?? ''));
      const target = match.players[toId];
      if (target && clue) {
        match.trades.push({ id: randomId('trd'), fromId: actorId, fromName: actor.nickname, toId, toName: target.nickname, clueId: clue.id, clueText: clue.text, createdAt: Date.now() });
        this.broadcastHostState();
      }
      return;
    }

    if (type === 'action:respond_trade') {
      const idx = match.trades.findIndex((t) => t.id === String(msg.tradeId ?? '') && t.toId === actorId);
      if (idx !== -1) {
        const trade = match.trades[idx];
        match.trades.splice(idx, 1);
        if (msg.accept) {
          actor.privateClues.unshift({ id: randomId('clu'), text: `(From ${trade.fromName}) ${trade.clueText}`, source: 'Clue Trade', createdAt: Date.now() });
        }
        this.broadcastHostState();
      }
      return;
    }

    if (type === 'action:warn' && actor.role === 'conductor') {
      const target = match.players[String(msg.targetId ?? '')];
      if (target) {
        target.warnings += 1;
        addBrowserTimeline(match, `Conductor ${actor.nickname} warned ${target.nickname}.`);
        this.broadcastHostState();
      }
      return;
    }

    if (type === 'action:ability' && actor.abilityChargesLeft > 0) {
      this.handleAbility(match, actorId, msg);
      this.broadcastHostState();
      return;
    }

    if (type === 'investigation:accuse' && actor.accusationsLeft > 0 && !match.activeInvestigation) {
      const target = match.players[String(msg.targetId ?? '')];
      if (!target || target.playerId === actorId) return;
      actor.accusationsLeft -= 1;
      const now = Date.now();
      match.phase = 'investigation';
      match.phaseStartedAt = now;
      match.phaseEndsAt = now + match.investigationMs;
      match.activeInvestigation = {
        id: randomId('inv'),
        accuserId: actorId,
        accuserName: actor.nickname,
        targetId: target.playerId,
        targetName: target.nickname,
        reason: cleanText(String(msg.reason ?? ''), 180) || 'Suspicious ticket behavior.',
        defenseStatement: null,
        startedAt: now,
        endsAt: match.phaseEndsAt,
        tallies: { guilty: 0, clear: 0, abstain: 0 },
        votersCount: 0,
        resolved: false,
        votes: {},
      };
      addBrowserTimeline(match, `${actor.nickname} accused ${target.nickname}.`);
      this.broadcastHostState();
      return;
    }

    if (type === 'investigation:defend' && match.activeInvestigation?.targetId === actorId) {
      match.activeInvestigation.defenseStatement = cleanText(String(msg.text ?? ''), 180);
      this.broadcastHostState();
      return;
    }

    if (type === 'investigation:vote' && match.activeInvestigation && !match.activeInvestigation.resolved) {
      const choice: VoteChoice = msg.choice === 'guilty' ? 'guilty' : msg.choice === 'clear' ? 'clear' : 'abstain';
      const inv = match.activeInvestigation;
      inv.votes[actorId] = choice;
      const vals = Object.values(inv.votes);
      inv.tallies = {
        guilty: vals.filter((v) => v === 'guilty').length,
        clear: vals.filter((v) => v === 'clear').length,
        abstain: vals.filter((v) => v === 'abstain').length,
      };
      inv.votersCount = vals.length;
      const eligible = Object.values(match.players).filter((p) => !p.offboarded).length;
      if (inv.votersCount >= eligible) {
        resolveBrowserInvestigation(match);
        match.phase = 'journey';
        match.phaseEndsAt = Date.now() + match.journeySegmentMs;
      }
      this.broadcastHostState();
      return;
    }

    if (type === 'host:advance_phase' && actorId === row.host_id) {
      const res = advanceBrowserMatchPhase(match);
      if (res) void this.finishMatchAsHost(res);
      this.broadcastHostState();
    }
  }

  private handleAbility(match: BrowserInternalMatch, actorId: string, msg: Record<string, unknown>): void {
    const actor = match.players[actorId];
    if (!actor) return;
    const now = Date.now();
    if (actor.role === 'ordinary_passenger') {
      actor.abilityChargesLeft -= 1;
      const intact = actor.publicTicketDestination === actor.trueDestination;
      actor.ticketVerifiedStatus = intact ? 'intact' : 'tampered';
      actor.privateClues.unshift({ id: randomId('clu'), text: intact ? `Ticket ${actor.ticketNumber} is INTACT for ${actor.trueDestination}.` : `ALERT: Ticket reads ${actor.publicTicketDestination}, not ${actor.trueDestination}!`, source: 'Ticket Verification', createdAt: now });
    } else if (actor.role === 'conductor') {
      const target = match.players[String(msg.targetId ?? '')];
      if (!target) return;
      actor.abilityChargesLeft -= 1;
      actor.ticketsInspected += 1;
      const tampered = target.ticketSwapped || target.publicTicketDestination !== target.trueDestination;
      if (tampered || ROLE_META[target.role].alignment === 'disruptor') actor.correctInspections += 1;
      actor.privateClues.unshift({ id: randomId('clu'), text: tampered ? `Inspection of ${target.nickname}: MISMATCH detected!` : `Inspection of ${target.nickname}: Ticket face matches ${target.publicTicketDestination}.`, source: 'Conductor Inspection', createdAt: now });
    } else if (actor.role === 'ticket_swapper') {
      const others = Object.values(match.players).filter((p) => p.playerId !== actorId);
      const tA = match.players[String(msg.targetId ?? '')] ?? others[0];
      const tB = match.players[String(msg.secondaryTargetId ?? '')] ?? others.find((x) => x.playerId !== tA?.playerId);
      if (!tA || !tB || tA.playerId === tB.playerId) return;
      actor.abilityChargesLeft -= 1;
      actor.swapsPerformed += 1;
      match.totalSwaps += 1;
      const tmp = tA.publicTicketDestination;
      tA.publicTicketDestination = tB.publicTicketDestination;
      tB.publicTicketDestination = tmp;
      tA.ticketSwapped = tA.publicTicketDestination !== tA.trueDestination;
      tB.ticketSwapped = tB.publicTicketDestination !== tB.trueDestination;
      actor.privateClues.unshift({ id: randomId('clu'), text: `Swapped tickets: ${tA.nickname} -> ${tA.publicTicketDestination}, ${tB.nickname} -> ${tB.publicTicketDestination}.`, source: 'Ticket Swap', createdAt: now });
    } else if (actor.role === 'secret_manipulator') {
      actor.abilityChargesLeft -= 1;
      actor.announcementsManipulated += 1;
      match.tamperedAnnouncementsCount += 1;
      const text = cleanText(String(msg.text ?? ''), 180) || 'Notice: Signal check ahead — shift to the Luggage Van.';
      match.announcements.unshift({ id: randomId('ann'), text, sourceLabel: 'Train PA', createdAt: now, stationName: match.route.stations[match.currentStationIndex], severity: 'warning', isTampered: true });
    } else if (actor.role === 'witness') {
      const unshared = actor.privateClues.find((c) => !c.shared);
      if (!unshared) return;
      actor.abilityChargesLeft -= 1;
      unshared.shared = true;
      actor.cluesShared += 1;
      match.publicClues.unshift({ id: randomId('pub'), text: unshared.text, sharedBy: `Witness (${actor.nickname})`, createdAt: now });
    } else if (actor.role === 'inspector_intern') {
      const target = match.players[String(msg.targetId ?? '')];
      if (!target) return;
      actor.abilityChargesLeft -= 1;
      actor.ticketsInspected += 1;
      const flagged = ROLE_META[target.role].alignment === 'disruptor' || target.ticketSwapped;
      actor.privateClues.unshift({ id: randomId('clu'), text: `Audit of ${target.nickname}: ${flagged ? 'FLAGGED anomaly.' : 'Clean serial.'}`, source: 'Manifest Audit', createdAt: now });
    } else if (actor.role === 'phantom_boarder') {
      actor.abilityChargesLeft -= 1;
      actor.stubsPlanted += 1;
      addBrowserCompartmentFeed(match, actor.compartment, 'An unmarked torn stub appeared near the doorway.');
    }
  }

  private async finishMatchAsHost(results: MatchResults): Promise<void> {
    const row = this.currentRoomRow;
    if (!row || !supabase) return;
    row.room_status = 'finished';
    await supabase.from('rooms').update({ room_status: 'finished' }).eq('id', row.id);

    for (const p of results.players) {
      await supabase.from('match_results').insert({
        match_id: results.matchId,
        room_code: results.roomCode,
        room_name: results.roomName,
        route_name: results.routeName,
        mode: results.mode,
        player_id: p.playerId,
        score: p.score,
        is_winner: p.isWinner,
        objectives_completed: p.objectiveCompleted,
        role_id: p.role,
        headline: results.headline,
        player_count: results.players.length,
        result_data: results,
      });

      const { data: prof } = await supabase.from('profiles').select('matches_played,wins,losses,total_score,destinations_reached,objectives_completed,achievements').eq('id', p.playerId).maybeSingle();
      if (prof) {
        const cur = prof as { matches_played: number; wins: number; losses: number; total_score: number; destinations_reached: number; objectives_completed: number; achievements: string[] | null };
        const achievements = new Set(Array.isArray(cur.achievements) ? cur.achievements : []);
        const nextMatches = (cur.matches_played ?? 0) + 1;
        const nextWins = (cur.wins ?? 0) + (p.isWinner ? 1 : 0);
        if (nextMatches >= 1) achievements.add('First Boarding');
        if (nextWins >= 1) achievements.add('Midnight Survivor');
        await supabase.from('profiles').update({
          matches_played: nextMatches,
          wins: nextWins,
          losses: (cur.losses ?? 0) + (p.isWinner ? 0 : 1),
          total_score: (cur.total_score ?? 0) + p.score,
          destinations_reached: (cur.destinations_reached ?? 0) + (p.destinationReached ? 1 : 0),
          objectives_completed: (cur.objectives_completed ?? 0) + (p.objectiveCompleted ? 1 : 0),
          favorite_role: p.role,
          achievements: Array.from(achievements),
        }).eq('id', p.playerId);
      }
    }
  }

  async getLeaderboard(): Promise<LeaderboardEntry[]> {
    const sb = this.getClient();
    const { data } = await sb
      .from('profiles')
      .select('id,nickname,avatar,matches_played,wins,total_score,favorite_role,accurate_accusations')
      .gt('matches_played', 0)
      .order('total_score', { ascending: false })
      .limit(25);
    if (!data) return [];
    return data.map((row) => {
      const r = row as { id: string; nickname: string; avatar: string; matches_played: number; wins: number; total_score: number; favorite_role: string | null; accurate_accusations: number };
      return {
        playerId: r.id,
        nickname: r.nickname,
        avatarId: r.avatar,
        wins: r.wins,
        matchesPlayed: r.matches_played,
        totalScore: r.total_score,
        winRate: r.matches_played > 0 ? Math.round((r.wins / r.matches_played) * 100) : 0,
        favoriteRole: (r.favorite_role as RoleId | null) ?? null,
        accurateAccusations: r.accurate_accusations ?? 0,
      };
    });
  }

  async getHighlights(): Promise<MatchHighlight[]> {
    const sb = this.getClient();
    const { data } = await sb
      .from('match_results')
      .select('match_id,room_name,route_name,mode,player_count,headline,score,created_at,profiles(nickname)')
      .order('created_at', { ascending: false })
      .limit(20);
    if (!data) return [];
    const seen = new Set<string>();
    const out: MatchHighlight[] = [];
    for (const row of data) {
      const r = row as unknown as {
        match_id: string;
        room_name: string;
        route_name: string;
        mode: MatchHighlight['mode'];
        player_count: number;
        headline: string;
        score: number;
        created_at: string;
        profiles?: { nickname?: string } | null;
      };
      if (seen.has(r.match_id)) continue;
      seen.add(r.match_id);
      out.push({
        matchId: r.match_id,
        roomName: r.room_name,
        routeName: r.route_name,
        mode: r.mode,
        playerCount: r.player_count,
        winningFaction: r.headline.includes('Disruptors') ? 'disruptors' : r.headline.includes('draw') ? 'split' : 'passengers',
        headline: r.headline,
        topPlayerName: r.profiles?.nickname ?? 'Passenger',
        topScore: r.score,
        endedAt: new Date(r.created_at).getTime(),
      });
      if (out.length >= 10) break;
    }
    return out;
  }
}

export const supabaseBackend = new SupabaseMultiplayerClient();
