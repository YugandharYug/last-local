import crypto from 'crypto';
import type {
  ActiveInvestigation,
  ActiveStationEvent,
  AnnouncementItem,
  CompartmentId,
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
} from '../shared/gameTypes.ts';
import { COMPARTMENTS, ROLE_META, ROUTES } from '../shared/gameTypes.ts';
import { pickLuggageItem, pickNextStationEvent } from './events.ts';
import type { StationEventType } from './events.ts';

export interface InternalPlayerMatchState {
  playerId: string;
  nickname: string;
  avatarId: string;
  outfitId: string;
  role: RoleId;
  trueDestination: string;
  publicTicketDestination: string;
  originalTicketDestination: string;
  ticketNumber: string;
  ticketSwapped: boolean;
  ticketVerifiedStatus: 'unverified' | 'intact' | 'tampered';
  compartment: CompartmentId;
  objectiveId: string;
  objectiveTitle: string;
  objectiveDescription: string;
  objectiveCompletedFlag: boolean;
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
  visitedCompartments: Set<CompartmentId>;
  offboarded: boolean;
}

export interface InternalTradeOffer {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  clueId: string;
  clueText: string;
  createdAt: number;
}

export interface InternalAnnouncement extends AnnouncementItem {
  isTampered: boolean;
  tamperedByPlayerId?: string;
}

export interface InternalInvestigation extends ActiveInvestigation {
  votes: Record<string, VoteChoice>;
}

export interface InternalMatchState {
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
  announcements: InternalAnnouncement[];
  publicClues: Array<{ id: string; text: string; sharedBy: string; createdAt: number }>;
  activeEvent: ActiveStationEvent | null;
  activeEventLuggageSecret: { name: string; clueText: string } | null;
  emergencyVotes: Record<string, 'continue' | 'investigate'>;
  recentEventTypes: StationEventType[];
  activeInvestigation: InternalInvestigation | null;
  timeline: MatchTimelineItem[];
  players: Record<string, InternalPlayerMatchState>;
  trades: InternalTradeOffer[];
  totalSwaps: number;
  tamperedAnnouncementsCount: number;
  accurateAccusationsCount: number;
  results: MatchResults | null;
  compartmentStubs: Partial<Record<CompartmentId, string[]>>;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function randomTicketNumber(): string {
  const prefix = ['WR', 'CR', 'HL', 'ML'][crypto.randomInt(0, 4)];
  const num = crypto.randomInt(1000, 9999);
  const suffix = ['A', 'B', 'K', 'N', 'X'][crypto.randomInt(0, 5)];
  return `${prefix}-${num}-${suffix}`;
}

/**
 * Dynamic role allocator: works cleanly for ANY participant count (2, 3, 4, 5, 6, 8, 12, 20+).
 * Keeps proportions balanced, avoids conflicting roles, and honors room settings.
 */
export function allocateRoles(count: number, settings: RoomSettings): RoleId[] {
  const roles: RoleId[] = [];
  const allowSwapping = settings.ticketSwappingEnabled;
  const allowManipulator = settings.announcementBluffingEnabled;

  if (count <= 1) {
    return ['ordinary_passenger'];
  }

  if (count === 2) {
    roles.push('conductor');
    roles.push(allowSwapping ? 'ticket_swapper' : allowManipulator ? 'secret_manipulator' : 'witness');
    return shuffle(roles);
  }

  if (count === 3) {
    roles.push('conductor');
    roles.push(allowSwapping ? 'ticket_swapper' : 'secret_manipulator');
    roles.push(settings.mode === 'no_trust' ? 'ordinary_passenger' : 'witness');
    return shuffle(roles);
  }

  // For 4+ participants, scale roles proportionally so every match stays balanced.
  const targetDisruptors = Math.max(1, Math.min(Math.floor(count * 0.34), Math.max(1, Math.floor(count / 2) - 1)));
  const targetConductors = count >= 10 ? 2 : 1;
  const targetObservers = settings.mode === 'no_trust' ? Math.floor(count / 6) : Math.max(1, Math.floor(count / 5));
  const targetInterns = count >= 6 ? 1 : 0;

  for (let i = 0; i < targetConductors; i += 1) roles.push('conductor');

  // Disruptor mix
  for (let i = 0; i < targetDisruptors; i += 1) {
    if (i === 0) {
      roles.push(allowSwapping ? 'ticket_swapper' : allowManipulator ? 'secret_manipulator' : 'phantom_boarder');
    } else if (i === 1) {
      roles.push(allowManipulator ? 'secret_manipulator' : allowSwapping ? 'ticket_swapper' : 'phantom_boarder');
    } else if (i === 2 && count >= 7) {
      roles.push('phantom_boarder');
    } else {
      const pool: RoleId[] = [];
      if (allowSwapping) pool.push('ticket_swapper');
      if (allowManipulator) pool.push('secret_manipulator');
      pool.push('phantom_boarder');
      roles.push(pool[i % pool.length]);
    }
  }

  for (let i = 0; i < targetObservers; i += 1) {
    if (roles.length < count) roles.push('witness');
  }
  for (let i = 0; i < targetInterns; i += 1) {
    if (roles.length < count) roles.push('inspector_intern');
  }

  while (roles.length < count) {
    roles.push('ordinary_passenger');
  }

  return shuffle(roles.slice(0, count));
}

function buildObjective(role: RoleId, trueDestination: string, otherStations: string[]): {
  id: string;
  title: string;
  description: string;
} {
  const decoyStation = otherStations[crypto.randomInt(0, otherStations.length)] ?? 'East Terminal';
  switch (role) {
    case 'conductor':
      return {
        id: 'obj_conductor_order',
        title: 'Keep the Manifest Clean',
        description: `Inspect at least one suspicious ticket and end the journey without wrongly accusing an innocent passenger.`,
      };
    case 'ticket_swapper':
      return {
        id: 'obj_swapper_chaos',
        title: 'Quiet Ticket Switch',
        description: `Swap tickets at least once and finish the journey without being flagged guilty by vote.`,
      };
    case 'secret_manipulator':
      return {
        id: 'obj_manipulator_signal',
        title: 'Hijack the PA System',
        description: `Broadcast a forged train announcement and avoid being voted guilty before ${trueDestination}.`,
      };
    case 'witness':
      return {
        id: 'obj_witness_truth',
        title: 'Hold or Reveal',
        description: `Share at least one clue with the train or preserve your hidden clue intact until ${trueDestination}.`,
      };
    case 'inspector_intern':
      return {
        id: 'obj_intern_audit',
        title: 'Serial Audit',
        description: `Audit at least one passenger serial number and reach ${trueDestination} with an intact ticket.`,
      };
    case 'phantom_boarder':
      return {
        id: 'obj_phantom_frame',
        title: 'Leave False Tracks',
        description: `Plant a misleading ticket stub in any compartment and evade guilt through ${decoyStation}.`,
      };
    default:
      return {
        id: 'obj_passenger_arrive',
        title: `Reach ${trueDestination}`,
        description: `Arrive with your ticket matching ${trueDestination}, visit at least two coaches, and keep credibility intact.`,
      };
  }
}

export function createMatch(
  roomCode: string,
  roomName: string,
  settings: RoomSettings,
  roster: Array<{ id: string; nickname: string; avatarId: string; outfitId: string }>
): InternalMatchState {
  const matchId = `mat_${crypto.randomBytes(6).toString('hex')}`;
  const route = ROUTES[crypto.randomInt(0, ROUTES.length)];
  const now = Date.now();

  // Dynamic duration scaling so a 5-20 minute match distributes phases smoothly.
  const totalMs = Math.max(4, Math.min(20, settings.matchDurationMinutes)) * 60 * 1000;
  const boardingMs = 15_000;
  const stationCount = route.stations.length - 1; // stops after departure
  const cycleTotal = Math.max(totalMs - boardingMs, 180_000);
  const perStopBudget = Math.floor(cycleTotal / Math.max(4, Math.min(stationCount, 6)));
  const journeySegmentMs = Math.max(22_000, Math.floor(perStopBudget * 0.56));
  const stationStopMs = Math.max(18_000, Math.floor(perStopBudget * 0.44));
  const investigationMs = 35_000;

  const shuffledRoster = shuffle(roster);
  const assignedRoles = allocateRoles(shuffledRoster.length, settings);
  const destinationPool = route.stations.slice(2); // meaningful later stations
  const compIds = COMPARTMENTS.map((c) => c.id);

  const players: Record<string, InternalPlayerMatchState> = {};
  const disruptorIds: string[] = [];

  shuffledRoster.forEach((p, idx) => {
    const role = assignedRoles[idx];
    const trueDestination = destinationPool[crypto.randomInt(0, destinationPool.length)];
    // Occasionally give disruptors a mismatched starting public cover if No Trust / Chaos
    const mismatchStart =
      (role === 'phantom_boarder' || (settings.mode === 'chaos' && idx % 3 === 0)) && destinationPool.length > 1;
    const altDest = destinationPool.find((s) => s !== trueDestination) ?? trueDestination;
    const publicTicketDestination = mismatchStart ? altDest : trueDestination;

    const startCompartment = compIds[idx % compIds.length];
    const objective = buildObjective(role, trueDestination, destinationPool.filter((s) => s !== trueDestination));

    const maxCharges = (() => {
      if (role === 'conductor') return Math.max(2, Math.ceil(shuffledRoster.length / 2));
      if (role === 'ticket_swapper') return Math.max(2, Math.ceil(shuffledRoster.length / 3));
      if (role === 'secret_manipulator') return 2;
      if (role === 'witness') return 2;
      if (role === 'inspector_intern') return 2;
      if (role === 'phantom_boarder') return 2;
      return 2; // ordinary_passenger verify ticket
    })();

    const accusationsLeft = settings.falseAccusationPenalty ? Math.max(1, Math.min(3, Math.ceil(shuffledRoster.length / 4))) : 3;

    if (ROLE_META[role].alignment === 'disruptor') {
      disruptorIds.push(p.id);
    }

    players[p.id] = {
      playerId: p.id,
      nickname: p.nickname,
      avatarId: p.avatarId,
      outfitId: p.outfitId,
      role,
      trueDestination,
      publicTicketDestination,
      originalTicketDestination: trueDestination,
      ticketNumber: randomTicketNumber(),
      ticketSwapped: mismatchStart,
      ticketVerifiedStatus: 'unverified',
      compartment: startCompartment,
      objectiveId: objective.id,
      objectiveTitle: objective.title,
      objectiveDescription: objective.description,
      objectiveCompletedFlag: false,
      abilityChargesLeft: maxCharges,
      abilityMaxCharges: maxCharges,
      accusationsLeft,
      warnings: 0,
      flaggedGuilty: false,
      credibility: 100,
      privateClues: [],
      compartmentFeed: [
        {
          id: `cf_${crypto.randomBytes(4).toString('hex')}`,
          text: `You boarded inside ${COMPARTMENTS.find((c) => c.id === startCompartment)?.name ?? 'General Coach'}.`,
          createdAt: now,
        },
      ],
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
      visitedCompartments: new Set<CompartmentId>([startCompartment]),
      offboarded: false,
    };
  });

  // Distribute asymmetric initial clues so every player has something unique to talk about!
  const allPlayerStates = Object.values(players);
  const clueCountPerPlayer = settings.mode === 'no_trust' ? 1 : 2;
  const disruptorPlayers = allPlayerStates.filter((p) => disruptorIds.includes(p.playerId));

  for (const p of allPlayerStates) {
    const others = allPlayerStates.filter((o) => o.playerId !== p.playerId);
    const randomOther = others.length > 0 ? others[crypto.randomInt(0, others.length)] : null;
    const oneDisruptor = disruptorPlayers.find((d) => d.playerId !== p.playerId) ?? null;

    if (p.role === 'witness' && oneDisruptor) {
      const compName = COMPARTMENTS.find((c) => c.id === oneDisruptor.compartment)?.name ?? 'a coach';
      p.privateClues.push({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: `Before departure, someone wearing a dark collar near ${compName} folded two tickets together.`,
        source: 'Boarding Sighting',
        compartment: oneDisruptor.compartment,
        createdAt: now,
      });
    } else if (p.role === 'conductor' && disruptorPlayers.length > 0) {
      const suspect = disruptorPlayers[crypto.randomInt(0, disruptorPlayers.length)];
      p.privateClues.push({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: `Ledger note: ticket ending in "${suspect.ticketNumber.slice(-1)}" showed fresh ink smudges at boarding.`,
        source: 'Station Manifest',
        compartment: 'conductor',
        createdAt: now,
      });
    } else if (ROLE_META[p.role].alignment === 'disruptor') {
      p.privateClues.push({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: `Disruptor briefing: keep suspicion away from your coach. ${route.stations[route.stations.length - 1]} holds the final audit.`,
        source: 'Night Dispatch',
        createdAt: now,
      });
    } else if (randomOther) {
      const destHint = randomOther.trueDestination;
      p.privateClues.push({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: `You overheard ${randomOther.nickname} asking a tea vendor about late trains passing ${destHint}.`,
        source: 'Platform Whisper',
        createdAt: now,
      });
    }

    if (clueCountPerPlayer >= 2 && others.length > 0) {
      const pick = others[crypto.randomInt(0, others.length)];
      const compName = COMPARTMENTS.find((c) => c.id === pick.compartment)?.name ?? 'General Coach';
      p.privateClues.push({
        id: `clu_${crypto.randomBytes(4).toString('hex')}`,
        text: `Passenger ticket check: ${pick.nickname} boarded in ${compName} with stub ${pick.ticketNumber.slice(0, 5)}***.`,
        source: 'Ticket Line',
        compartment: pick.compartment,
        createdAt: now,
      });
    }
  }

  const openingAnnouncement: InternalAnnouncement = {
    id: `ann_${crypto.randomBytes(4).toString('hex')}`,
    text: `Attention passengers: ${route.trainNumber} ${route.name} is now boarding at ${route.stations[0]}. Verify your destination before doors close.`,
    sourceLabel: 'Station PA',
    createdAt: now,
    stationName: route.stations[0],
    severity: 'info',
    isTampered: false,
  };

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
    investigationMs,
    powerOutageActive: false,
    announcements: [openingAnnouncement],
    publicClues: [],
    activeEvent: null,
    activeEventLuggageSecret: null,
    emergencyVotes: {},
    recentEventTypes: [],
    activeInvestigation: null,
    timeline: [
      {
        id: `tl_${crypto.randomBytes(4).toString('hex')}`,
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

export function addTimelineEntry(match: InternalMatchState, summary: string): void {
  match.timeline.push({
    id: `tl_${crypto.randomBytes(4).toString('hex')}`,
    stationIndex: match.currentStationIndex,
    stationName: match.route.stations[match.currentStationIndex] ?? match.route.stations[0],
    phase: match.phase,
    summary,
    timestamp: Date.now(),
  });
}

export function addCompartmentFeed(match: InternalMatchState, compartment: CompartmentId, text: string): void {
  const now = Date.now();
  for (const p of Object.values(match.players)) {
    if (p.compartment === compartment && !p.offboarded) {
      p.compartmentFeed.unshift({
        id: `cf_${crypto.randomBytes(4).toString('hex')}`,
        text,
        createdAt: now,
      });
      if (p.compartmentFeed.length > 25) {
        p.compartmentFeed = p.compartmentFeed.slice(0, 25);
      }
    }
  }
}

export function advanceMatchPhase(match: InternalMatchState): { completed: boolean; results: MatchResults | null; announcement?: string } {
  const now = Date.now();
  if (match.phase === 'final_destination') {
    return { completed: true, results: match.results };
  }

  // If investigation timer expired without manual resolve, finalize vote now.
  if (match.phase === 'investigation' && match.activeInvestigation && !match.activeInvestigation.resolved) {
    resolveInvestigation(match);
    match.phase = 'journey';
    match.phaseStartedAt = now;
    match.phaseEndsAt = now + match.journeySegmentMs;
    match.powerOutageActive = false;
    return { completed: false, results: null };
  }

  if (match.phase === 'boarding') {
    match.phase = 'journey';
    match.phaseStartedAt = now;
    match.phaseEndsAt = now + match.journeySegmentMs;
    const text = `Doors closing. Last Local departing ${match.route.stations[0]} toward ${match.route.stations[1]}.`;
    match.announcements.unshift({
      id: `ann_${crypto.randomBytes(4).toString('hex')}`,
      text,
      sourceLabel: 'Train PA',
      createdAt: now,
      stationName: match.route.stations[0],
      severity: 'info',
      isTampered: false,
    });
    addTimelineEntry(match, text);
    return { completed: false, results: null, announcement: text };
  }

  if (match.phase === 'journey') {
    // Move to next station
    const nextIdx = match.currentStationIndex + 1;
    if (nextIdx >= match.route.stations.length - 1 || now >= match.matchEndsAt) {
      match.currentStationIndex = match.route.stations.length - 1;
      const results = finalizeMatch(match);
      return { completed: true, results, announcement: results.headline };
    }

    match.currentStationIndex = nextIdx;
    const stationName = match.route.stations[nextIdx];
    match.phase = 'station_stop';
    match.phaseStartedAt = now;
    match.emergencyVotes = {};

    const upcomingUnvisited = match.route.stations.slice(nextIdx + 1, -1).filter((s) => !match.skippedStations.includes(s));
    const skippedCandidate = upcomingUnvisited.length > 0 ? upcomingUnvisited[0] : undefined;
    const luggagePick = pickLuggageItem();

    const event = pickNextStationEvent(
      match.settings.mode,
      match.settings,
      match.recentEventTypes,
      stationName,
      match.stationStopMs,
      { skippedStation: skippedCandidate, luggageName: luggagePick.name }
    );
    match.recentEventTypes.push(event.type);
    match.activeEvent = event;

    if (event.type === 'delayed_train') {
      match.phaseEndsAt = now + match.stationStopMs + 12_000;
      event.endsAt = match.phaseEndsAt;
    } else {
      match.phaseEndsAt = now + match.stationStopMs;
    }

    match.powerOutageActive = event.type === 'power_failure';

    if (event.type === 'unexpected_announcement' && skippedCandidate) {
      match.skippedStations.push(skippedCandidate);
    }

    if (event.type === 'lost_luggage') {
      const suspectList = Object.values(match.players).filter((p) => ROLE_META[p.role].alignment === 'disruptor');
      const hintTarget =
        suspectList.length > 0
          ? suspectList[crypto.randomInt(0, suspectList.length)].trueDestination
          : match.route.stations[match.route.stations.length - 1];
      match.activeEventLuggageSecret = {
        name: luggagePick.name,
        clueText: `${luggagePick.cluePrefix} ${hintTarget}.`,
      };
    } else {
      match.activeEventLuggageSecret = null;
    }

    // Subtle compartment clue refresh at each stop
    const compWithStub = Object.entries(match.compartmentStubs).find(([, list]) => list && list.length > 0);
    if (compWithStub) {
      addCompartmentFeed(match, compWithStub[0] as CompartmentId, `Someone spotted a torn stub near the window frame: "${compWithStub[1]![0]}".`);
    }

    match.announcements.unshift({
      id: `ann_${crypto.randomBytes(4).toString('hex')}`,
      text: `Arriving at ${stationName}. ${event.title}: ${event.description}`,
      sourceLabel: event.type === 'power_failure' ? 'Backup PA' : 'Station PA',
      createdAt: now,
      stationName,
      severity: event.type === 'emergency_stop' || event.type === 'power_failure' ? 'alert' : 'warning',
      isTampered: false,
    });
    if (match.announcements.length > 30) {
      match.announcements = match.announcements.slice(0, 30);
    }

    addTimelineEntry(match, `Stopped at ${stationName} — ${event.title}.`);
    return { completed: false, results: null, announcement: `${stationName}: ${event.title}` };
  }

  if (match.phase === 'station_stop') {
    // Handle emergency stop outcome
    if (match.activeEvent?.type === 'emergency_stop') {
      const values = Object.values(match.emergencyVotes);
      const investigateVotes = values.filter((v) => v === 'investigate').length;
      const continueVotes = values.filter((v) => v === 'continue').length;
      if (investigateVotes > continueVotes) {
        const note = `Emergency vote passed (${investigateVotes}-${continueVotes}): a quick ticket audit reveals extra whispers in the General Coach.`;
        match.publicClues.unshift({
          id: `pub_${crypto.randomBytes(4).toString('hex')}`,
          text: note,
          sharedBy: 'Emergency Vote',
          createdAt: now,
        });
        addTimelineEntry(match, note);
      }
    }

    match.powerOutageActive = false;
    match.activeEvent = null;
    match.activeEventLuggageSecret = null;

    if (match.currentStationIndex >= match.route.stations.length - 2 || now >= match.matchEndsAt) {
      match.currentStationIndex = match.route.stations.length - 1;
      const results = finalizeMatch(match);
      return { completed: true, results, announcement: results.headline };
    }

    match.phase = 'journey';
    match.phaseStartedAt = now;
    match.phaseEndsAt = now + match.journeySegmentMs;
    const nextName = match.route.stations[match.currentStationIndex + 1] ?? match.route.stations[match.route.stations.length - 1];
    const msg = `Departing ${match.route.stations[match.currentStationIndex]}. Next stop: ${nextName}.`;
    match.announcements.unshift({
      id: `ann_${crypto.randomBytes(4).toString('hex')}`,
      text: msg,
      sourceLabel: 'Train PA',
      createdAt: now,
      stationName: match.route.stations[match.currentStationIndex],
      severity: 'info',
      isTampered: false,
    });
    addTimelineEntry(match, msg);
    return { completed: false, results: null, announcement: msg };
  }

  return { completed: false, results: null };
}

export function resolveInvestigation(match: InternalMatchState): string {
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
  const targetIsDisruptor = target ? ROLE_META[target.role].alignment === 'disruptor' : false;

  let outcomeText = '';
  if (guilty > clear && target) {
    target.flaggedGuilty = true;
    target.credibility = Math.max(0, target.credibility - 35);
    if (targetIsDisruptor) {
      match.accurateAccusationsCount += 1;
      if (accuser) {
        accuser.accurateAccusations += 1;
        accuser.credibility = Math.min(120, accuser.credibility + 20);
      }
      outcomeText = `Vote passed (${guilty} Guilty / ${clear} Clear): ${target.nickname} was flagged! Signs of ticket tampering surfaced.`;
    } else {
      target.timesWronglyAccused += 1;
      if (accuser && match.settings.falseAccusationPenalty) {
        accuser.falseAccusations += 1;
        accuser.credibility = Math.max(0, accuser.credibility - 30);
      }
      outcomeText = `Vote passed (${guilty} Guilty / ${clear} Clear): ${target.nickname} was flagged, though their ticket stub appeared genuine.`;
    }
  } else if (target) {
    target.timesWronglyAccused += 1;
    if (accuser && match.settings.falseAccusationPenalty && !targetIsDisruptor) {
      accuser.falseAccusations += 1;
      accuser.credibility = Math.max(0, accuser.credibility - 15);
    }
    outcomeText = `${target.nickname} was cleared (${guilty} Guilty / ${clear} Clear). ${accuser?.nickname ?? 'The accuser'} loses trust standing.`;
  } else {
    outcomeText = 'Investigation dismissed with no majority.';
  }

  inv.outcomeText = outcomeText;
  match.publicClues.unshift({
    id: `pub_${crypto.randomBytes(4).toString('hex')}`,
    text: outcomeText,
    sharedBy: 'Investigation',
    createdAt: Date.now(),
  });
  addTimelineEntry(match, outcomeText);
  return outcomeText;
}

export function finalizeMatch(match: InternalMatchState): MatchResults {
  const now = Date.now();
  match.phase = 'final_destination';
  match.phaseStartedAt = now;
  match.phaseEndsAt = now;
  match.powerOutageActive = false;
  match.activeEvent = null;

  if (match.activeInvestigation && !match.activeInvestigation.resolved) {
    resolveInvestigation(match);
  }

  const allPlayers = Object.values(match.players);
  const disruptors = allPlayers.filter((p) => ROLE_META[p.role].alignment === 'disruptor');
  const passengers = allPlayers.filter((p) => ROLE_META[p.role].alignment !== 'disruptor');

  const disruptorsCaught = disruptors.filter((d) => d.flaggedGuilty).length;
  const passengersIntact = passengers.filter((p) => p.publicTicketDestination === p.trueDestination && !p.flaggedGuilty).length;

  let winningFaction: 'passengers' | 'disruptors' | 'split' = 'passengers';
  if (disruptors.length > 0 && disruptorsCaught === 0 && (match.totalSwaps > 0 || match.tamperedAnnouncementsCount > 0)) {
    winningFaction = 'disruptors';
  } else if (disruptors.length > 0 && passengersIntact >= Math.ceil(passengers.length / 2) && disruptorsCaught > 0) {
    winningFaction = 'passengers';
  } else if (disruptors.length > 0 && disruptorsCaught > 0) {
    winningFaction = 'split';
  }

  const headline =
    winningFaction === 'passengers'
      ? `Passengers prevailed at ${match.route.stations[match.route.stations.length - 1]}.`
      : winningFaction === 'disruptors'
      ? `Disruptors slipped through the night unseen.`
      : `A chaotic draw — secrets surfaced too late.`;

  const scored: MatchResultPlayer[] = allPlayers.map((p) => {
    const alignment = ROLE_META[p.role].alignment;
    const destinationReached = p.publicTicketDestination === p.trueDestination && !match.skippedStations.includes(p.trueDestination);
    let objectiveCompleted = false;
    let score = 100;
    const notes: string[] = [];

    if (destinationReached) {
      score += 140;
      notes.push(`Reached ${p.trueDestination} (+140)`);
    } else if (p.publicTicketDestination !== p.trueDestination) {
      notes.push(`Ticket misdirected to ${p.publicTicketDestination}`);
    } else if (match.skippedStations.includes(p.trueDestination)) {
      notes.push(`${p.trueDestination} was skipped`);
    }

    switch (p.role) {
      case 'conductor':
        objectiveCompleted = p.ticketsInspected > 0 && p.falseAccusations === 0;
        score += p.correctInspections * 60;
        if (p.correctInspections > 0) notes.push(`Exposed ${p.correctInspections} tampering (+${p.correctInspections * 60})`);
        break;
      case 'ticket_swapper':
        objectiveCompleted = p.swapsPerformed > 0 && !p.flaggedGuilty;
        score += p.swapsPerformed * 75;
        if (p.swapsPerformed > 0) notes.push(`Pulled off ${p.swapsPerformed} swap(s) (+${p.swapsPerformed * 75})`);
        break;
      case 'secret_manipulator':
        objectiveCompleted = p.announcementsManipulated > 0 && !p.flaggedGuilty;
        score += p.announcementsManipulated * 75;
        if (p.announcementsManipulated > 0) notes.push(`Altered ${p.announcementsManipulated} announcement(s) (+${p.announcementsManipulated * 75})`);
        break;
      case 'witness':
        objectiveCompleted = p.cluesShared > 0 || p.privateClues.length > 0;
        score += p.cluesShared * 45;
        if (p.cluesShared > 0) notes.push(`Shared ${p.cluesShared} verified clue(s) (+${p.cluesShared * 45})`);
        break;
      case 'inspector_intern':
        objectiveCompleted = p.ticketsInspected > 0 && destinationReached;
        score += p.ticketsInspected * 45;
        break;
      case 'phantom_boarder':
        objectiveCompleted = p.stubsPlanted > 0 && !p.flaggedGuilty;
        score += p.stubsPlanted * 65;
        break;
      default:
        objectiveCompleted = destinationReached && p.visitedCompartments.size >= 2;
        if (p.visitedCompartments.size >= 2) notes.push(`Explored ${p.visitedCompartments.size} coaches`);
        break;
    }

    if (objectiveCompleted) {
      score += 120;
      notes.push(`Secret objective completed (+120)`);
    }
    if (p.accurateAccusations > 0) {
      score += p.accurateAccusations * 80;
      notes.push(`Accurate accusation (+${p.accurateAccusations * 80})`);
    }
    if (p.falseAccusations > 0 && match.settings.falseAccusationPenalty) {
      score -= p.falseAccusations * 45;
      notes.push(`False accusation penalty (-${p.falseAccusations * 45})`);
    }
    if (p.timesWronglyAccused > 0) {
      score += p.timesWronglyAccused * 35;
      notes.push(`Vindicated after suspicion (+${p.timesWronglyAccused * 35})`);
    }
    if (p.flaggedGuilty && alignment === 'disruptor') {
      score -= 80;
      notes.push('Caught by passenger vote (-80)');
    }
    if (p.luggageItem) {
      score += 30;
      notes.push(`Claimed ${p.luggageItem.name} (+30)`);
    }

    const isWinner =
      winningFaction === 'split'
        ? objectiveCompleted
        : winningFaction === 'passengers'
        ? alignment !== 'disruptor'
        : alignment === 'disruptor';

    if (isWinner) {
      score += 80;
    }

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

  scored.sort((a, b) => b.score - a.score);
  scored.forEach((p, idx) => {
    p.rank = idx + 1;
  });

  addTimelineEntry(match, `Final station reached: ${match.route.stations[match.route.stations.length - 1]}. ${headline}`);

  // Reveal tampered announcements now that match ended
  for (const ann of match.announcements) {
    if (ann.isTampered) {
      ann.wasTamperedRevealed = true;
    }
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
    players: scored,
    timeline: match.timeline,
    tamperedAnnouncements: match.tamperedAnnouncementsCount,
    totalSwaps: match.totalSwaps,
    accurateAccusations: match.accurateAccusationsCount,
  };
  match.results = results;
  return results;
}

export function buildPublicMatchState(match: InternalMatchState, viewerId?: string): PublicMatchState {
  const now = Date.now();
  const compartmentCounts: Record<CompartmentId, number> = {
    general: 0,
    reserved: 0,
    luggage: 0,
    conductor: 0,
    engine: 0,
  };
  let disruptorCount = 0;
  let investigatorCount = 0;
  let observerCount = 0;
  let passengerCount = 0;

  for (const p of Object.values(match.players)) {
    compartmentCounts[p.compartment] = (compartmentCounts[p.compartment] ?? 0) + 1;
    const align = ROLE_META[p.role].alignment;
    if (align === 'disruptor') disruptorCount += 1;
    else if (p.role === 'conductor' || p.role === 'inspector_intern') investigatorCount += 1;
    else if (align === 'observer') observerCount += 1;
    else passengerCount += 1;
  }

  const totalStops = Math.max(1, match.route.stations.length - 1);
  const progressPercent = Math.min(100, Math.round((match.currentStationIndex / totalStops) * 100));

  const publicAnnouncements: AnnouncementItem[] = match.announcements.map((a) => ({
    id: a.id,
    text: a.text,
    sourceLabel: a.sourceLabel,
    createdAt: a.createdAt,
    stationName: a.stationName,
    severity: a.severity,
    wasTamperedRevealed: match.phase === 'final_destination' ? a.isTampered : undefined,
  }));

  let activeEventView: ActiveStationEvent | null = null;
  if (match.activeEvent) {
    const emergencyVals = Object.values(match.emergencyVotes);
    activeEventView = {
      ...match.activeEvent,
      data: {
        ...match.activeEvent.data,
        voteContinue:
          match.activeEvent.type === 'emergency_stop' ? emergencyVals.filter((v) => v === 'continue').length : undefined,
        voteInvestigate:
          match.activeEvent.type === 'emergency_stop' ? emergencyVals.filter((v) => v === 'investigate').length : undefined,
        hasVoted: viewerId ? Boolean(match.emergencyVotes[viewerId]) : false,
      },
    };
  }

  let activeInvestigationView: ActiveInvestigation | null = null;
  if (match.activeInvestigation) {
    const inv = match.activeInvestigation;
    activeInvestigationView = {
      id: inv.id,
      accuserId: inv.accuserId,
      accuserName: inv.accuserName,
      targetId: inv.targetId,
      targetName: inv.targetName,
      reason: inv.reason,
      defenseStatement: inv.defenseStatement,
      startedAt: inv.startedAt,
      endsAt: inv.endsAt,
      tallies: inv.tallies,
      votersCount: Object.keys(inv.votes).length,
      resolved: inv.resolved,
      outcomeText: inv.outcomeText,
    };
  }

  return {
    matchId: match.matchId,
    phase: match.phase,
    route: match.route,
    currentStationIndex: match.currentStationIndex,
    currentStationName: match.route.stations[match.currentStationIndex] ?? match.route.stations[0],
    nextStationName:
      match.route.stations[Math.min(match.currentStationIndex + 1, match.route.stations.length - 1)] ??
      match.route.stations[match.route.stations.length - 1],
    skippedStations: [...match.skippedStations],
    progressPercent,
    phaseEndsAt: match.phaseEndsAt,
    matchEndsAt: match.matchEndsAt,
    powerOutageActive: match.powerOutageActive,
    lightsDimmed: match.powerOutageActive,
    announcements: publicAnnouncements,
    activeEvent: activeEventView,
    activeInvestigation: activeInvestigationView,
    timeline: match.timeline,
    publicClues: match.publicClues,
    compartmentCounts,
    roleBalanceSummary: {
      totalParticipants: Object.keys(match.players).length,
      disruptorCount,
      investigatorCount,
      observerCount,
      passengerCount,
    },
    results: match.results,
    serverNow: now,
  };
}

export function buildPrivatePlayerState(match: InternalMatchState, playerId: string): PrivatePlayerState | null {
  const p = match.players[playerId];
  if (!p) return null;

  const fellowDisruptors: Array<{ id: string; nickname: string; roleName: string }> = [];
  if (ROLE_META[p.role].alignment === 'disruptor') {
    for (const other of Object.values(match.players)) {
      if (other.playerId !== playerId && ROLE_META[other.role].alignment === 'disruptor') {
        fellowDisruptors.push({
          id: other.playerId,
          nickname: other.nickname,
          roleName: ROLE_META[other.role].name,
        });
      }
    }
  }

  const incomingTrades: TradeOfferView[] = match.trades
    .filter((t) => t.toId === playerId)
    .map((t) => ({
      id: t.id,
      fromId: t.fromId,
      fromName: t.fromName,
      toId: t.toId,
      toName: t.toName,
      cluePreview: 'Private clue exchange offer',
      createdAt: t.createdAt,
    }));

  const objectiveProgress = (() => {
    if (p.role === 'conductor') return `${p.ticketsInspected} ticket(s) inspected · ${p.falseAccusations} false accusation(s)`;
    if (p.role === 'ticket_swapper') return `${p.swapsPerformed} swap(s) performed`;
    if (p.role === 'secret_manipulator') return `${p.announcementsManipulated} forged announcement(s)`;
    if (p.role === 'witness') return `${p.cluesShared} clue(s) shared`;
    if (p.role === 'inspector_intern') return `${p.ticketsInspected} serial audit(s)`;
    if (p.role === 'phantom_boarder') return `${p.stubsPlanted} stub(s) planted`;
    return `${p.visitedCompartments.size} coach(es) visited`;
  })();

  return {
    matchId: match.matchId,
    playerId: p.playerId,
    role: p.role,
    roleMeta: ROLE_META[p.role],
    trueDestination: p.trueDestination,
    publicTicketDestination: p.publicTicketDestination,
    ticketNumber: p.ticketNumber,
    ticketVerifiedStatus: p.ticketVerifiedStatus,
    objectiveId: p.objectiveId,
    objectiveTitle: p.objectiveTitle,
    objectiveDescription: p.objectiveDescription,
    objectiveProgress,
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
