// Browser-safe game engine for Supabase Realtime mode (no Node crypto dependency).
import type {
  ActiveInvestigation,
  ActiveStationEvent,
  AnnouncementItem,
  CompartmentId,
  GameMode,
  MatchPhase,
  MatchResultPlayer,
  MatchResults,
  MatchTimelineItem,
  PrivateClue,
  PrivatePlayerState,
  PublicMatchState,
  RoleId,
  RoomSettings,
  RouteDefinition,
  TradeOfferView,
  VoteChoice,
} from '../../shared/gameTypes';
import { COMPARTMENTS, ROLE_META, ROUTES } from '../../shared/gameTypes';

function randomInt(min: number, maxExclusive: number): number {
  const range = Math.max(1, maxExclusive - min);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return min + (arr[0] % range);
  }
  return min + Math.floor(Math.random() * range);
}

export function randomId(prefix: string): string {
  const bytes = new Uint8Array(5);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export function randomRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[randomInt(0, alphabet.length)];
  }
  return out;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function randomTicketNumber(): string {
  const prefix = ['WR', 'CR', 'HL', 'ML'][randomInt(0, 4)];
  const num = randomInt(1000, 9999);
  const suffix = ['A', 'B', 'K', 'N', 'X'][randomInt(0, 5)];
  return `${prefix}-${num}-${suffix}`;
}

export type StationEventType = ActiveStationEvent['type'];

const LUGGAGE_ITEMS = [
  { name: 'Brass Tiffin Box', cluePrefix: 'Initials scratched underneath match a ticket ending near' },
  { name: 'Rain-Soaked Diary', cluePrefix: 'A torn entry insists someone changed coaches right after' },
  { name: 'Unclaimed Leather Satchel', cluePrefix: 'Carbon-copy receipt inside lists a tampered stop near' },
  { name: 'Locked Tin Suitcase', cluePrefix: 'A chalked platform mark points away from' },
];

const EVENT_DEFS: Array<{
  type: StationEventType;
  title: string;
  desc: (station: string, extra?: string) => string;
  weight: (mode: GameMode, settings: RoomSettings) => number;
}> = [
  {
    type: 'ticket_inspection',
    title: 'Ticket Inspection',
    desc: (s) => `The bell rings at ${s}. Verify your ticket or inspect a suspect before doors close.`,
    weight: () => 2.4,
  },
  {
    type: 'unexpected_announcement',
    title: 'Unexpected Announcement',
    desc: (s, extra) =>
      extra
        ? `Platform speakers crackle at ${s}: "${extra} has been skipped due to wet signal relays."`
        : `Static cuts through ${s}. The PA just broadcast a surprise reroute warning.`,
    weight: (m) => (m === 'chaos' ? 2.8 : 1.6),
  },
  {
    type: 'power_failure',
    title: 'Power Failure',
    desc: (s) => `Overhead tubes flicker out at ${s}. Emergency lamps stay dim while relays reset.`,
    weight: (m, st) => (!st.powerOutagesEnabled ? 0 : m === 'chaos' ? 2.6 : 1.5),
  },
  {
    type: 'compartment_change',
    title: 'Compartment Change',
    desc: (s) => `Crowding at ${s} pushes gangway doors open. Move freely between coaches.`,
    weight: () => 1.8,
  },
  {
    type: 'lost_luggage',
    title: 'Lost Luggage',
    desc: (s, extra) =>
      `A stray item (${extra ?? 'locked parcel'}) slides across the Luggage Van at ${s}. First inside may claim it.`,
    weight: (m) => (m === 'no_trust' ? 1.2 : 2.1),
  },
  {
    type: 'delayed_train',
    title: 'Delayed Train',
    desc: (s) => `A red signal holds the train at ${s}. Extra time lets passengers compare clues.`,
    weight: (m) => (m === 'chaos' ? 2.0 : 1.3),
  },
  {
    type: 'emergency_stop',
    title: 'Emergency Stop',
    desc: (s) => `The brake chain snaps outside ${s}. Vote to continue onward or investigate.`,
    weight: (m) => (m === 'chaos' ? 2.4 : 1.4),
  },
];

export interface BrowserPlayerMatchState {
  playerId: string;
  nickname: string;
  avatarId: string;
  outfitId: string;
  role: RoleId;
  trueDestination: string;
  publicTicketDestination: string;
  ticketNumber: string;
  ticketSwapped: boolean;
  ticketVerifiedStatus: 'unverified' | 'intact' | 'tampered';
  compartment: CompartmentId;
  objectiveId: string;
  objectiveTitle: string;
  objectiveDescription: string;
  abilityChargesLeft: number;
  abilityMaxCharges: number;
  accusationsLeft: number;
  warnings: number;
  flaggedGuilty: boolean;
  credibility: number;
  privateClues: PrivateClue[];
  compartmentFeed: Array<{ id: string; text: string; createdAt: number }>;
  personalNotes: string[];
  luggageItem: { name: string; clueText: string } | null;
  swapsPerformed: number;
  announcementsManipulated: number;
  cluesShared: number;
  ticketsInspected: number;
  correctInspections: number;
  stubsPlanted: number;
  accurateAccusations: number;
  falseAccusations: number;
  timesWronglyAccused: number;
  visitedCompartments: CompartmentId[];
  offboarded: boolean;
}

export interface BrowserInternalMatch {
  matchId: string;
  roomCode: string;
  roomName: string;
  settings: RoomSettings;
  route: RouteDefinition;
  phase: MatchPhase;
  currentStationIndex: number;
  skippedStations: string[];
  phaseStartedAt: number;
  phaseEndsAt: number;
  matchStartedAt: number;
  matchEndsAt: number;
  boardingMs: number;
  journeySegmentMs: number;
  stationStopMs: number;
  investigationMs: number;
  powerOutageActive: boolean;
  announcements: Array<AnnouncementItem & { isTampered: boolean }>;
  publicClues: Array<{ id: string; text: string; sharedBy: string; createdAt: number }>;
  activeEvent: ActiveStationEvent | null;
  activeEventLuggageSecret: { name: string; clueText: string } | null;
  emergencyVotes: Record<string, 'continue' | 'investigate'>;
  recentEventTypes: StationEventType[];
  activeInvestigation: (ActiveInvestigation & { votes: Record<string, VoteChoice> }) | null;
  timeline: MatchTimelineItem[];
  players: Record<string, BrowserPlayerMatchState>;
  trades: Array<{
    id: string;
    fromId: string;
    fromName: string;
    toId: string;
    toName: string;
    clueId: string;
    clueText: string;
    createdAt: number;
  }>;
  totalSwaps: number;
  tamperedAnnouncementsCount: number;
  accurateAccusationsCount: number;
  results: MatchResults | null;
  compartmentStubs: Partial<Record<CompartmentId, string[]>>;
}

export function allocateRoles(count: number, settings: RoomSettings): RoleId[] {
  const roles: RoleId[] = [];
  if (count <= 1) return ['ordinary_passenger'];
  if (count === 2) {
    return shuffle([
      'conductor',
      settings.ticketSwappingEnabled ? 'ticket_swapper' : settings.announcementBluffingEnabled ? 'secret_manipulator' : 'witness',
    ]);
  }
  if (count === 3) {
    return shuffle([
      'conductor',
      settings.ticketSwappingEnabled ? 'ticket_swapper' : 'secret_manipulator',
      settings.mode === 'no_trust' ? 'ordinary_passenger' : 'witness',
    ]);
  }
  const targetDisruptors = Math.max(1, Math.min(Math.floor(count * 0.34), Math.max(1, Math.floor(count / 2) - 1)));
  const targetConductors = count >= 10 ? 2 : 1;
  const targetObservers = settings.mode === 'no_trust' ? Math.floor(count / 6) : Math.max(1, Math.floor(count / 5));
  const targetInterns = count >= 6 ? 1 : 0;

  for (let i = 0; i < targetConductors; i += 1) roles.push('conductor');
  for (let i = 0; i < targetDisruptors; i += 1) {
    if (i === 0) roles.push(settings.ticketSwappingEnabled ? 'ticket_swapper' : 'secret_manipulator');
    else if (i === 1) roles.push(settings.announcementBluffingEnabled ? 'secret_manipulator' : 'ticket_swapper');
    else if (i === 2 && count >= 7) roles.push('phantom_boarder');
    else roles.push('ticket_swapper');
  }
  for (let i = 0; i < targetObservers; i += 1) if (roles.length < count) roles.push('witness');
  for (let i = 0; i < targetInterns; i += 1) if (roles.length < count) roles.push('inspector_intern');
  while (roles.length < count) roles.push('ordinary_passenger');
  return shuffle(roles.slice(0, count));
}

function buildObjective(role: RoleId, trueDest: string) {
  switch (role) {
    case 'conductor':
      return { id: 'obj_conductor', title: 'Keep the Manifest Clean', description: 'Inspect at least one ticket and avoid false accusations.' };
    case 'ticket_swapper':
      return { id: 'obj_swapper', title: 'Quiet Ticket Switch', description: 'Swap tickets at least once and avoid being voted guilty.' };
    case 'secret_manipulator':
      return { id: 'obj_manip', title: 'Hijack the PA System', description: `Broadcast a forged announcement and stay clear through ${trueDest}.` };
    case 'witness':
      return { id: 'obj_witness', title: 'Hold or Reveal', description: `Share a verified clue or keep your private clue intact until ${trueDest}.` };
    case 'inspector_intern':
      return { id: 'obj_intern', title: 'Serial Audit', description: `Audit a serial number and arrive at ${trueDest} intact.` };
    case 'phantom_boarder':
      return { id: 'obj_phantom', title: 'Leave False Tracks', description: 'Plant a torn stub and avoid being voted guilty.' };
    default:
      return { id: 'obj_passenger', title: `Reach ${trueDest}`, description: `Arrive with your ticket matching ${trueDest} and explore 2+ coaches.` };
  }
}

export function createBrowserMatch(
  roomCode: string,
  roomName: string,
  settings: RoomSettings,
  roster: Array<{ id: string; nickname: string; avatarId: string; outfitId: string }>
): BrowserInternalMatch {
  const matchId = randomId('mat');
  const route = ROUTES[randomInt(0, ROUTES.length)];
  const now = Date.now();
  const totalMs = Math.max(4, Math.min(20, settings.matchDurationMinutes)) * 60 * 1000;
  const boardingMs = 15_000;
  const cycleTotal = Math.max(totalMs - boardingMs, 180_000);
  const perStop = Math.floor(cycleTotal / Math.max(4, Math.min(route.stations.length - 1, 6)));
  const journeySegmentMs = Math.max(22_000, Math.floor(perStop * 0.56));
  const stationStopMs = Math.max(18_000, Math.floor(perStop * 0.44));

  const shuffledRoster = shuffle(roster);
  const roles = allocateRoles(shuffledRoster.length, settings);
  const destPool = route.stations.slice(2);
  const compIds = COMPARTMENTS.map((c) => c.id);
  const players: Record<string, BrowserPlayerMatchState> = {};
  const disruptorIds: string[] = [];

  shuffledRoster.forEach((p, idx) => {
    const role = roles[idx];
    const trueDestination = destPool[randomInt(0, destPool.length)];
    const mismatchStart = (role === 'phantom_boarder' || (settings.mode === 'chaos' && idx % 3 === 0)) && destPool.length > 1;
    const altDest = destPool.find((s) => s !== trueDestination) ?? trueDestination;
    const publicTicketDestination = mismatchStart ? altDest : trueDestination;
    const startComp = compIds[idx % compIds.length];
    const obj = buildObjective(role, trueDestination);
    const maxCharges = role === 'conductor' ? Math.max(2, Math.ceil(shuffledRoster.length / 2)) : 2;
    if (ROLE_META[role].alignment === 'disruptor') disruptorIds.push(p.id);

    players[p.id] = {
      playerId: p.id,
      nickname: p.nickname,
      avatarId: p.avatarId,
      outfitId: p.outfitId,
      role,
      trueDestination,
      publicTicketDestination,
      ticketNumber: randomTicketNumber(),
      ticketSwapped: mismatchStart,
      ticketVerifiedStatus: 'unverified',
      compartment: startComp,
      objectiveId: obj.id,
      objectiveTitle: obj.title,
      objectiveDescription: obj.description,
      abilityChargesLeft: maxCharges,
      abilityMaxCharges: maxCharges,
      accusationsLeft: settings.falseAccusationPenalty ? Math.max(1, Math.min(3, Math.ceil(shuffledRoster.length / 4))) : 3,
      warnings: 0,
      flaggedGuilty: false,
      credibility: 100,
      privateClues: [],
      compartmentFeed: [{ id: randomId('cf'), text: `You boarded inside ${COMPARTMENTS.find((c) => c.id === startComp)?.name ?? 'General Coach'}.`, createdAt: now }],
      personalNotes: [],
      luggageItem: null,
      swapsPerformed: 0,
      announcementsManipulated: 0,
      cluesShared: 0,
      ticketsInspected: 0,
      correctInspections: 0,
      stubsPlanted: 0,
      accurateAccusations: 0,
      falseAccusations: 0,
      timesWronglyAccused: 0,
      visitedCompartments: [startComp],
      offboarded: false,
    };
  });

  const allStates = Object.values(players);
  const disruptorPlayers = allStates.filter((p) => disruptorIds.includes(p.playerId));
  for (const p of allStates) {
    const others = allStates.filter((o) => o.playerId !== p.playerId);
    const other = others.length > 0 ? others[randomInt(0, others.length)] : null;
    const d = disruptorPlayers.find((x) => x.playerId !== p.playerId);
    if (p.role === 'witness' && d) {
      p.privateClues.push({
        id: randomId('clu'),
        text: `Before departure, someone near ${COMPARTMENTS.find((c) => c.id === d.compartment)?.name ?? 'a coach'} folded two tickets together.`,
        source: 'Boarding Sighting',
        compartment: d.compartment,
        createdAt: now,
      });
    } else if (p.role === 'conductor' && disruptorPlayers.length > 0) {
      const suspect = disruptorPlayers[randomInt(0, disruptorPlayers.length)];
      p.privateClues.push({
        id: randomId('clu'),
        text: `Ledger note: ticket ending in "${suspect.ticketNumber.slice(-1)}" showed fresh ink smudges.`,
        source: 'Station Manifest',
        compartment: 'conductor',
        createdAt: now,
      });
    } else if (ROLE_META[p.role].alignment === 'disruptor') {
      p.privateClues.push({
        id: randomId('clu'),
        text: `Disruptor briefing: keep suspicion off your coach before ${route.stations[route.stations.length - 1]}.`,
        source: 'Night Dispatch',
        createdAt: now,
      });
    } else if (other) {
      p.privateClues.push({
        id: randomId('clu'),
        text: `You overheard ${other.nickname} asking about late trains near ${other.trueDestination}.`,
        source: 'Platform Whisper',
        createdAt: now,
      });
    }
    if (settings.mode !== 'no_trust' && other) {
      p.privateClues.push({
        id: randomId('clu'),
        text: `${other.nickname} boarded in ${COMPARTMENTS.find((c) => c.id === other.compartment)?.name ?? 'General Coach'} with stub ${other.ticketNumber.slice(0, 5)}***.`,
        source: 'Ticket Line',
        compartment: other.compartment,
        createdAt: now,
      });
    }
  }

  return {
    matchId,
    roomCode,
    roomName,
    settings,
    route,
    phase: 'boarding',
    currentStationIndex: 0,
    skippedStations: [],
    phaseStartedAt: now,
    phaseEndsAt: now + boardingMs,
    matchStartedAt: now,
    matchEndsAt: now + boardingMs + cycleTotal,
    boardingMs,
    journeySegmentMs,
    stationStopMs,
    investigationMs: 35_000,
    powerOutageActive: false,
    announcements: [
      {
        id: randomId('ann'),
        text: `Attention passengers: ${route.trainNumber} ${route.name} is boarding at ${route.stations[0]}.`,
        sourceLabel: 'Station PA',
        createdAt: now,
        stationName: route.stations[0],
        severity: 'info',
        isTampered: false,
      },
    ],
    publicClues: [],
    activeEvent: null,
    activeEventLuggageSecret: null,
    emergencyVotes: {},
    recentEventTypes: [],
    activeInvestigation: null,
    timeline: [
      {
        id: randomId('tl'),
        stationIndex: 0,
        stationName: route.stations[0],
        phase: 'boarding',
        summary: `${shuffledRoster.length} passengers boarded ${route.trainNumber} ${route.name}.`,
        timestamp: now,
      },
    ],
    players,
    trades: [],
    totalSwaps: 0,
    tamperedAnnouncementsCount: 0,
    accurateAccusationsCount: 0,
    results: null,
    compartmentStubs: {},
  };
}

export function addBrowserTimeline(match: BrowserInternalMatch, summary: string): void {
  match.timeline.push({
    id: randomId('tl'),
    stationIndex: match.currentStationIndex,
    stationName: match.route.stations[match.currentStationIndex] ?? match.route.stations[0],
    phase: match.phase,
    summary,
    timestamp: Date.now(),
  });
}

export function addBrowserCompartmentFeed(match: BrowserInternalMatch, comp: CompartmentId, text: string): void {
  const now = Date.now();
  for (const p of Object.values(match.players)) {
    if (p.compartment === comp && !p.offboarded) {
      p.compartmentFeed.unshift({ id: randomId('cf'), text, createdAt: now });
      if (p.compartmentFeed.length > 25) p.compartmentFeed = p.compartmentFeed.slice(0, 25);
    }
  }
}

export function resolveBrowserInvestigation(match: BrowserInternalMatch): string {
  const inv = match.activeInvestigation;
  if (!inv || inv.resolved) return '';
  const guilty = Object.values(inv.votes).filter((v) => v === 'guilty').length;
  const clear = Object.values(inv.votes).filter((v) => v === 'clear').length;
  const abstain = Object.values(inv.votes).filter((v) => v === 'abstain').length;
  inv.tallies = { guilty, clear, abstain };
  inv.votersCount = Object.keys(inv.votes).length;
  inv.resolved = true;

  const target = match.players[inv.targetId];
  const accuser = match.players[inv.accuserId];
  const isDisruptor = target ? ROLE_META[target.role].alignment === 'disruptor' : false;
  let text = 'Investigation dismissed.';
  if (guilty > clear && target) {
    target.flaggedGuilty = true;
    target.credibility = Math.max(0, target.credibility - 35);
    if (isDisruptor) {
      match.accurateAccusationsCount += 1;
      if (accuser) {
        accuser.accurateAccusations += 1;
        accuser.credibility = Math.min(120, accuser.credibility + 20);
      }
      text = `Vote passed (${guilty}-${clear}): ${target.nickname} was flagged with ticket tampering signs!`;
    } else {
      target.timesWronglyAccused += 1;
      if (accuser && match.settings.falseAccusationPenalty) {
        accuser.falseAccusations += 1;
        accuser.credibility = Math.max(0, accuser.credibility - 30);
      }
      text = `Vote passed (${guilty}-${clear}): ${target.nickname} was flagged, though their stub seemed intact.`;
    }
  } else if (target) {
    target.timesWronglyAccused += 1;
    if (accuser && match.settings.falseAccusationPenalty && !isDisruptor) {
      accuser.falseAccusations += 1;
      accuser.credibility = Math.max(0, accuser.credibility - 15);
    }
    text = `${target.nickname} was cleared (${guilty}-${clear}).`;
  }
  inv.outcomeText = text;
  match.publicClues.unshift({ id: randomId('pub'), text, sharedBy: 'Investigation', createdAt: Date.now() });
  addBrowserTimeline(match, text);
  return text;
}

export function finalizeBrowserMatch(match: BrowserInternalMatch): MatchResults {
  const now = Date.now();
  match.phase = 'final_destination';
  match.phaseEndsAt = now;
  match.powerOutageActive = false;
  match.activeEvent = null;
  if (match.activeInvestigation && !match.activeInvestigation.resolved) {
    resolveBrowserInvestigation(match);
  }
  const all = Object.values(match.players);
  const disruptors = all.filter((p) => ROLE_META[p.role].alignment === 'disruptor');
  const passengers = all.filter((p) => ROLE_META[p.role].alignment !== 'disruptor');
  const caught = disruptors.filter((d) => d.flaggedGuilty).length;
  const intact = passengers.filter((p) => p.publicTicketDestination === p.trueDestination && !p.flaggedGuilty).length;

  let winningFaction: 'passengers' | 'disruptors' | 'split' = 'passengers';
  if (disruptors.length > 0 && caught === 0 && (match.totalSwaps > 0 || match.tamperedAnnouncementsCount > 0)) {
    winningFaction = 'disruptors';
  } else if (disruptors.length > 0 && caught > 0 && intact < Math.ceil(passengers.length / 2)) {
    winningFaction = 'split';
  }

  const headline =
    winningFaction === 'passengers'
      ? `Passengers prevailed at ${match.route.stations[match.route.stations.length - 1]}.`
      : winningFaction === 'disruptors'
      ? `Disruptors slipped through the night unseen.`
      : `A chaotic draw — secrets surfaced too late.`;

  const players: MatchResultPlayer[] = all.map((p) => {
    const alignment = ROLE_META[p.role].alignment;
    const destinationReached = p.publicTicketDestination === p.trueDestination && !match.skippedStations.includes(p.trueDestination);
    let score = 100 + (destinationReached ? 140 : 0);
    let objectiveCompleted = false;
    const notes: string[] = [];
    if (destinationReached) notes.push(`Reached ${p.trueDestination} (+140)`);
    if (p.role === 'conductor') {
      objectiveCompleted = p.ticketsInspected > 0 && p.falseAccusations === 0;
      score += p.correctInspections * 60;
    } else if (p.role === 'ticket_swapper') {
      objectiveCompleted = p.swapsPerformed > 0 && !p.flaggedGuilty;
      score += p.swapsPerformed * 75;
    } else if (p.role === 'secret_manipulator') {
      objectiveCompleted = p.announcementsManipulated > 0 && !p.flaggedGuilty;
      score += p.announcementsManipulated * 75;
    } else if (p.role === 'witness') {
      objectiveCompleted = p.cluesShared > 0 || p.privateClues.length > 0;
      score += p.cluesShared * 45;
    } else if (p.role === 'inspector_intern') {
      objectiveCompleted = p.ticketsInspected > 0 && destinationReached;
      score += p.ticketsInspected * 45;
    } else if (p.role === 'phantom_boarder') {
      objectiveCompleted = p.stubsPlanted > 0 && !p.flaggedGuilty;
      score += p.stubsPlanted * 65;
    } else {
      objectiveCompleted = destinationReached && p.visitedCompartments.length >= 2;
    }
    if (objectiveCompleted) {
      score += 120;
      notes.push('Objective completed (+120)');
    }
    score += p.accurateAccusations * 80 + p.timesWronglyAccused * 35 + (p.luggageItem ? 30 : 0);
    if (match.settings.falseAccusationPenalty) score -= p.falseAccusations * 45;
    if (p.flaggedGuilty && alignment === 'disruptor') score -= 80;
    const isWinner =
      winningFaction === 'split'
        ? objectiveCompleted
        : winningFaction === 'passengers'
        ? alignment !== 'disruptor'
        : alignment === 'disruptor';
    if (isWinner) score += 80;

    return {
      playerId: p.playerId,
      nickname: p.nickname,
      avatarId: p.avatarId,
      outfitId: p.outfitId,
      role: p.role,
      roleName: ROLE_META[p.role].name,
      alignment,
      trueDestination: p.trueDestination,
      finalTicketDestination: p.publicTicketDestination,
      ticketWasSwapped: p.ticketSwapped,
      destinationReached,
      objectiveTitle: p.objectiveTitle,
      objectiveCompleted,
      warnings: p.warnings,
      flaggedGuilty: p.flaggedGuilty,
      score: Math.max(0, score),
      rank: 1,
      isWinner,
      notes,
    };
  });

  players.sort((a, b) => b.score - a.score);
  players.forEach((p, idx) => { p.rank = idx + 1; });

  for (const ann of match.announcements) {
    if (ann.isTampered) ann.wasTamperedRevealed = true;
  }

  const results: MatchResults = {
    matchId: match.matchId,
    roomCode: match.roomCode,
    roomName: match.roomName,
    routeName: match.route.name,
    mode: match.settings.mode,
    winningFaction,
    headline,
    endedAt: now,
    players,
    timeline: match.timeline,
    tamperedAnnouncements: match.tamperedAnnouncementsCount,
    totalSwaps: match.totalSwaps,
    accurateAccusations: match.accurateAccusationsCount,
  };
  match.results = results;
  return results;
}

export function advanceBrowserMatchPhase(match: BrowserInternalMatch): MatchResults | null {
  const now = Date.now();
  if (match.phase === 'final_destination') return match.results;
  if (match.phase === 'investigation' && match.activeInvestigation && !match.activeInvestigation.resolved) {
    resolveBrowserInvestigation(match);
    match.phase = 'journey';
    match.phaseStartedAt = now;
    match.phaseEndsAt = now + match.journeySegmentMs;
    match.powerOutageActive = false;
    return null;
  }
  if (match.phase === 'boarding') {
    match.phase = 'journey';
    match.phaseStartedAt = now;
    match.phaseEndsAt = now + match.journeySegmentMs;
    const text = `Doors closing. Departing ${match.route.stations[0]} toward ${match.route.stations[1]}.`;
    match.announcements.unshift({ id: randomId('ann'), text, sourceLabel: 'Train PA', createdAt: now, stationName: match.route.stations[0], severity: 'info', isTampered: false });
    addBrowserTimeline(match, text);
    return null;
  }
  if (match.phase === 'journey') {
    const nextIdx = match.currentStationIndex + 1;
    if (nextIdx >= match.route.stations.length - 1 || now >= match.matchEndsAt) {
      match.currentStationIndex = match.route.stations.length - 1;
      return finalizeBrowserMatch(match);
    }
    match.currentStationIndex = nextIdx;
    const stationName = match.route.stations[nextIdx];
    match.phase = 'station_stop';
    match.phaseStartedAt = now;
    match.emergencyVotes = {};
    const weighted = EVENT_DEFS.map((d) => ({
      d,
      w: d.weight(match.settings.mode, match.settings) * (match.recentEventTypes.slice(-2).includes(d.type) ? 0.25 : 1),
    })).filter((x) => x.w > 0);
    const total = weighted.reduce((s, x) => s + x.w, 0);
    let r = Math.random() * total;
    let chosen = weighted[0].d;
    for (const x of weighted) {
      r -= x.w;
      if (r <= 0) { chosen = x.d; break; }
    }
    const skipped = match.route.stations.slice(nextIdx + 1, -1).find((s) => !match.skippedStations.includes(s));
    const luggage = LUGGAGE_ITEMS[randomInt(0, LUGGAGE_ITEMS.length)];
    const extra = chosen.type === 'unexpected_announcement' ? skipped : chosen.type === 'lost_luggage' ? luggage.name : undefined;
    const duration = chosen.type === 'delayed_train' ? match.stationStopMs + 10_000 : match.stationStopMs;
    match.phaseEndsAt = now + duration;
    match.powerOutageActive = chosen.type === 'power_failure';
    if (chosen.type === 'unexpected_announcement' && skipped) match.skippedStations.push(skipped);
    match.recentEventTypes.push(chosen.type);
    match.activeEvent = {
      id: randomId('evt'),
      type: chosen.type,
      title: chosen.title,
      description: chosen.desc(stationName, extra),
      stationName,
      startedAt: now,
      endsAt: match.phaseEndsAt,
      data: {
        availableItem: chosen.type === 'lost_luggage' ? luggage.name : undefined,
        skippedStation: chosen.type === 'unexpected_announcement' ? skipped : undefined,
        voteContinue: chosen.type === 'emergency_stop' ? 0 : undefined,
        voteInvestigate: chosen.type === 'emergency_stop' ? 0 : undefined,
      },
    };
    if (chosen.type === 'lost_luggage') {
      const disruptors = Object.values(match.players).filter((p) => ROLE_META[p.role].alignment === 'disruptor');
      const hint = disruptors.length > 0 ? disruptors[0].trueDestination : match.route.stations[match.route.stations.length - 1];
      match.activeEventLuggageSecret = { name: luggage.name, clueText: `${luggage.cluePrefix} ${hint}.` };
    } else {
      match.activeEventLuggageSecret = null;
    }
    match.announcements.unshift({
      id: randomId('ann'),
      text: `Arriving at ${stationName}. ${chosen.title}: ${match.activeEvent.description}`,
      sourceLabel: chosen.type === 'power_failure' ? 'Backup PA' : 'Station PA',
      createdAt: now,
      stationName,
      severity: chosen.type === 'emergency_stop' || chosen.type === 'power_failure' ? 'alert' : 'warning',
      isTampered: false,
    });
    addBrowserTimeline(match, `Stopped at ${stationName} — ${chosen.title}.`);
    return null;
  }
  if (match.phase === 'station_stop') {
    match.powerOutageActive = false;
    match.activeEvent = null;
    match.activeEventLuggageSecret = null;
    if (match.currentStationIndex >= match.route.stations.length - 2 || now >= match.matchEndsAt) {
      match.currentStationIndex = match.route.stations.length - 1;
      return finalizeBrowserMatch(match);
    }
    match.phase = 'journey';
    match.phaseStartedAt = now;
    match.phaseEndsAt = now + match.journeySegmentMs;
    const nextName = match.route.stations[match.currentStationIndex + 1];
    addBrowserTimeline(match, `Departing ${match.route.stations[match.currentStationIndex]} toward ${nextName}.`);
    return null;
  }
  return null;
}

export function buildBrowserPublicMatch(match: BrowserInternalMatch, viewerId?: string): PublicMatchState {
  const counts: Record<CompartmentId, number> = { general: 0, reserved: 0, luggage: 0, conductor: 0, engine: 0 };
  let d = 0; let inv = 0; let obs = 0; let pax = 0;
  for (const p of Object.values(match.players)) {
    counts[p.compartment] = (counts[p.compartment] ?? 0) + 1;
    const a = ROLE_META[p.role].alignment;
    if (a === 'disruptor') d += 1;
    else if (p.role === 'conductor' || p.role === 'inspector_intern') inv += 1;
    else if (a === 'observer') obs += 1;
    else pax += 1;
  }
  const totalStops = Math.max(1, match.route.stations.length - 1);
  const emergencyVals = Object.values(match.emergencyVotes);
  return {
    matchId: match.matchId,
    phase: match.phase,
    route: match.route,
    currentStationIndex: match.currentStationIndex,
    currentStationName: match.route.stations[match.currentStationIndex] ?? match.route.stations[0],
    nextStationName: match.route.stations[Math.min(match.currentStationIndex + 1, match.route.stations.length - 1)],
    skippedStations: [...match.skippedStations],
    progressPercent: Math.min(100, Math.round((match.currentStationIndex / totalStops) * 100)),
    phaseEndsAt: match.phaseEndsAt,
    matchEndsAt: match.matchEndsAt,
    powerOutageActive: match.powerOutageActive,
    lightsDimmed: match.powerOutageActive,
    announcements: match.announcements.map((a) => ({
      id: a.id,
      text: a.text,
      sourceLabel: a.sourceLabel,
      createdAt: a.createdAt,
      stationName: a.stationName,
      severity: a.severity,
      wasTamperedRevealed: match.phase === 'final_destination' ? a.isTampered : undefined,
    })),
    activeEvent: match.activeEvent
      ? {
          ...match.activeEvent,
          data: {
            ...match.activeEvent.data,
            voteContinue: match.activeEvent.type === 'emergency_stop' ? emergencyVals.filter((v) => v === 'continue').length : undefined,
            voteInvestigate: match.activeEvent.type === 'emergency_stop' ? emergencyVals.filter((v) => v === 'investigate').length : undefined,
            hasVoted: viewerId ? Boolean(match.emergencyVotes[viewerId]) : false,
          },
        }
      : null,
    activeInvestigation: match.activeInvestigation
      ? {
          id: match.activeInvestigation.id,
          accuserId: match.activeInvestigation.accuserId,
          accuserName: match.activeInvestigation.accuserName,
          targetId: match.activeInvestigation.targetId,
          targetName: match.activeInvestigation.targetName,
          reason: match.activeInvestigation.reason,
          defenseStatement: match.activeInvestigation.defenseStatement,
          startedAt: match.activeInvestigation.startedAt,
          endsAt: match.activeInvestigation.endsAt,
          tallies: match.activeInvestigation.tallies,
          votersCount: Object.keys(match.activeInvestigation.votes).length,
          resolved: match.activeInvestigation.resolved,
          outcomeText: match.activeInvestigation.outcomeText,
        }
      : null,
    timeline: match.timeline,
    publicClues: match.publicClues,
    compartmentCounts: counts,
    roleBalanceSummary: { totalParticipants: Object.keys(match.players).length, disruptorCount: d, investigatorCount: inv, observerCount: obs, passengerCount: pax },
    results: match.results,
    serverNow: Date.now(),
  };
}

export function buildBrowserPrivateState(match: BrowserInternalMatch, playerId: string): PrivatePlayerState | null {
  const p = match.players[playerId];
  if (!p) return null;
  const fellowDisruptors =
    ROLE_META[p.role].alignment === 'disruptor'
      ? Object.values(match.players)
          .filter((o) => o.playerId !== playerId && ROLE_META[o.role].alignment === 'disruptor')
          .map((o) => ({ id: o.playerId, nickname: o.nickname, roleName: ROLE_META[o.role].name }))
      : [];
  const incomingTrades: TradeOfferView[] = match.trades
    .filter((t) => t.toId === playerId)
    .map((t) => ({ id: t.id, fromId: t.fromId, fromName: t.fromName, toId: t.toId, toName: t.toName, cluePreview: 'Private clue exchange offer', createdAt: t.createdAt }));
  return {
    matchId: match.matchId,
    playerId,
    role: p.role,
    roleMeta: ROLE_META[p.role],
    trueDestination: p.trueDestination,
    publicTicketDestination: p.publicTicketDestination,
    ticketNumber: p.ticketNumber,
    ticketVerifiedStatus: p.ticketVerifiedStatus,
    objectiveId: p.objectiveId,
    objectiveTitle: p.objectiveTitle,
    objectiveDescription: p.objectiveDescription,
    objectiveProgress:
      p.role === 'conductor'
        ? `${p.ticketsInspected} inspected`
        : p.role === 'ticket_swapper'
        ? `${p.swapsPerformed} swap(s)`
        : p.role === 'secret_manipulator'
        ? `${p.announcementsManipulated} forged PA`
        : p.role === 'witness'
        ? `${p.cluesShared} shared`
        : `${p.visitedCompartments.length} coach(es) visited`,
    abilityChargesLeft: p.abilityChargesLeft,
    abilityMaxCharges: p.abilityMaxCharges,
    accusationsLeft: p.accusationsLeft,
    hasVotedInInvestigation: match.activeInvestigation ? Boolean(match.activeInvestigation.votes[playerId]) : false,
    hasVotedEmergency: Boolean(match.emergencyVotes[playerId]),
    privateClues: p.privateClues,
    compartmentFeed: p.compartmentFeed,
    incomingTrades,
    fellowDisruptors,
    personalNotes: p.personalNotes,
    luggageItem: p.luggageItem,
  };
}
