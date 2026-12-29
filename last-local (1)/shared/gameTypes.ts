export type GameMode = 'normal' | 'chaos' | 'no_trust' | 'friends';

export type Difficulty = 'relaxed' | 'standard' | 'intense';

export type CompartmentId = 'general' | 'reserved' | 'luggage' | 'conductor' | 'engine';

export type RoleId =
  | 'ordinary_passenger'
  | 'ticket_swapper'
  | 'conductor'
  | 'secret_manipulator'
  | 'witness'
  | 'inspector_intern'
  | 'phantom_boarder';

export type MatchPhase =
  | 'boarding'
  | 'journey'
  | 'station_stop'
  | 'investigation'
  | 'final_destination';

export type RoomStatus = 'waiting' | 'in_progress' | 'finished' | 'closed';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected' | 'offboarded';

export type VoteChoice = 'guilty' | 'clear' | 'abstain';

export interface RouteDefinition {
  id: string;
  name: string;
  trainNumber: string;
  stations: string[];
}

export const ROUTES: RouteDefinition[] = [
  {
    id: 'night-mainline',
    name: 'Night Mainline',
    trainNumber: '01:05 Down',
    stations: [
      'Andheri Junction',
      'Chandni Nagar',
      'Mill Road',
      'Old Fort',
      'City Central',
      'Riverside',
      'Night Market',
      'East Terminal',
    ],
  },
  {
    id: 'dockyard-express',
    name: 'Dockyard Local',
    trainNumber: '01:18 Harbour',
    stations: [
      'West Depot',
      'Iron Bridge',
      'Bazaar Halt',
      'Mill Road',
      'Old Fort',
      'Salt Docks',
      'Riverside',
      'Harbor Gate',
    ],
  },
  {
    id: 'monsoon-loop',
    name: 'Monsoon Loop',
    trainNumber: '01:32 Slow',
    stations: [
      'Kala Chowki',
      'Chandni Nagar',
      'Telegraph Hill',
      'City Central',
      'Rainy Crossing',
      'Night Market',
      'Clock Tower',
      'East Terminal',
    ],
  },
];

export interface CompartmentMeta {
  id: CompartmentId;
  name: string;
  shortName: string;
  coachCode: string;
  description: string;
  perks: string;
}

export const COMPARTMENTS: CompartmentMeta[] = [
  {
    id: 'general',
    name: 'General Coach',
    shortName: 'General',
    coachCode: 'G-1',
    description: 'Crowded benches, overheard whispers, and passengers hiding in plain sight.',
    perks: 'Public gossip clues often surface here.',
  },
  {
    id: 'reserved',
    name: 'Reserved Sleeper',
    shortName: 'Reserved',
    coachCode: 'S-4',
    description: 'Berth numbers, stamped reservation slips, and quiet observation.',
    perks: 'Verify berth alignments and ticket dates.',
  },
  {
    id: 'luggage',
    name: 'Luggage Van',
    shortName: 'Luggage',
    coachCode: 'LV-2',
    description: 'Unclaimed trunks, torn carbon stubs, and broken parcel seals.',
    perks: 'Best place to claim lost luggage items.',
  },
  {
    id: 'conductor',
    name: 'Conductor Cabin',
    shortName: 'Cabin',
    coachCode: 'TC-0',
    description: 'Punch stamps, route ledgers, and the passenger manifest desk.',
    perks: 'Conductors & interns gain stronger ticket checks.',
  },
  {
    id: 'engine',
    name: 'Engine Section',
    shortName: 'Engine',
    coachCode: 'EN-9',
    description: 'Announcement mic console, circuit switches, and brake valves.',
    perks: 'Announcements and signal overrides originate here.',
  },
];

export interface RoleMeta {
  id: RoleId;
  name: string;
  alignment: 'passenger' | 'disruptor' | 'observer';
  shortSummary: string;
  abilityName: string;
  abilityHint: string;
  minPlayersRecommended: number;
}

export const ROLE_META: Record<RoleId, RoleMeta> = {
  ordinary_passenger: {
    id: 'ordinary_passenger',
    name: 'Ordinary Passenger',
    alignment: 'passenger',
    shortSummary: 'Protect your true destination, spot ticket anomalies, and avoid false accusations.',
    abilityName: 'Verify Ticket',
    abilityHint: 'Check your own stamped ticket to confirm whether it has been tampered with.',
    minPlayersRecommended: 2,
  },
  conductor: {
    id: 'conductor',
    name: 'Ticket Conductor',
    alignment: 'passenger',
    shortSummary: 'Inspect suspicious tickets, issue formal warnings, and uncover deception aboard.',
    abilityName: 'Inspect Ticket',
    abilityHint: 'Inspect a passenger ticket to check for mismatch or tampering.',
    minPlayersRecommended: 2,
  },
  ticket_swapper: {
    id: 'ticket_swapper',
    name: 'Ticket Swapper',
    alignment: 'disruptor',
    shortSummary: 'Quietly swap tickets between passengers to derail their destinations without getting caught.',
    abilityName: 'Swap Tickets',
    abilityHint: 'Exchange the public ticket destination of two other passengers.',
    minPlayersRecommended: 2,
  },
  secret_manipulator: {
    id: 'secret_manipulator',
    name: 'Secret Manipulator',
    alignment: 'disruptor',
    shortSummary: 'Alter station announcements and spread doubt so passengers miss or distrust stops.',
    abilityName: 'Alter Announcement',
    abilityHint: 'Broadcast a forged public announcement over the train speaker system.',
    minPlayersRecommended: 4,
  },
  witness: {
    id: 'witness',
    name: 'Night Witness',
    alignment: 'observer',
    shortSummary: 'You see quiet fragments others miss. Share wisely or hoard truth for bonus points.',
    abilityName: 'Release Clue',
    abilityHint: 'Broadcast one of your private clues to the entire train for credibility.',
    minPlayersRecommended: 3,
  },
  inspector_intern: {
    id: 'inspector_intern',
    name: 'Manifest Clerk',
    alignment: 'passenger',
    shortSummary: 'Cross-reference ticket serial suffixes against the night manifest to flag inconsistencies.',
    abilityName: 'Audit Serial',
    abilityHint: 'Compare a passenger ticket serial against the conductor ledger.',
    minPlayersRecommended: 6,
  },
  phantom_boarder: {
    id: 'phantom_boarder',
    name: 'Phantom Boarder',
    alignment: 'disruptor',
    shortSummary: 'Plant torn stubs to frame compartments and deflect suspicion from fellow disruptors.',
    abilityName: 'Plant Stub',
    abilityHint: 'Drop a misleading ticket stub into your current compartment.',
    minPlayersRecommended: 7,
  },
};

export interface AvatarOption {
  id: string;
  label: string;
  initials: string;
  color: string;
  ring: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  { id: 'chai', label: 'Chai Vendor', initials: 'CV', color: '#8B5E34', ring: '#F5B84B' },
  { id: 'clerk', label: 'Night Clerk', initials: 'NC', color: '#284B63', ring: '#78A6C8' },
  { id: 'student', label: 'Late Student', initials: 'LS', color: '#3E5C52', ring: '#5FBF89' },
  { id: 'musician', label: 'Sitar Case', initials: 'SC', color: '#6E3B4B', ring: '#E08C9D' },
  { id: 'journalist', label: 'Reporter', initials: 'RP', color: '#3C465E', ring: '#A7B6D9' },
  { id: 'tailor', label: 'Master Tailor', initials: 'MT', color: '#6B4E2E', ring: '#D9AE73' },
  { id: 'doctor', label: 'On-Call Doc', initials: 'OD', color: '#2C595D', ring: '#6BC4C9' },
  { id: 'courier', label: 'Parcel Runner', initials: 'PR', color: '#5A3D31', ring: '#E07A5F' },
];

export interface OutfitOption {
  id: string;
  label: string;
  accent: string;
  description: string;
}

export const OUTFIT_OPTIONS: OutfitOption[] = [
  { id: 'raincoat', label: 'Monsoon Trench', accent: '#6C849D', description: 'Damp collar, brass buttons' },
  { id: 'kurta', label: 'Indigo Kurta', accent: '#4C6B94', description: 'Folded ticket pocket' },
  { id: 'blazer', label: 'Station Blazer', accent: '#8A6D46', description: 'Vintage railway lapel' },
  { id: 'shawl', label: 'Night Shawl', accent: '#7E4E5A', description: 'Conceals folded stubs' },
];

export const MODE_META: Record<
  GameMode,
  { name: string; tagline: string; description: string }
> = {
  normal: {
    name: 'Normal Journey',
    tagline: 'Balanced deduction',
    description: 'Destinations, tickets, station events, and measured accusations.',
  },
  chaos: {
    name: 'Chaos Journey',
    tagline: 'Heavy monsoon twists',
    description: 'Frequent outages, rerouted stops, lost luggage, and wilder objectives.',
  },
  no_trust: {
    name: 'No Trust Mode',
    tagline: 'Minimal shared intel',
    description: 'Compartment whispers stay sealed and fewer public clues appear.',
  },
  friends: {
    name: 'Friends Mode',
    tagline: 'Custom house rules',
    description: 'Tailor lobby size, timers, event rate, and secret-role intensity.',
  },
};

export interface RoomSettings {
  mode: GameMode;
  difficulty: Difficulty;
  matchDurationMinutes: number; // 5 - 20
  minPlayers: number; // 2 - 24
  maxPlayers: number; // 2 - 24
  powerOutagesEnabled: boolean;
  ticketSwappingEnabled: boolean;
  falseAccusationPenalty: boolean;
  announcementBluffingEnabled: boolean;
}

export interface PlayerIdentity {
  id: string;
  nickname: string;
  avatarId: string;
  outfitId: string;
  isGuest: boolean;
  hasAccount: boolean;
  unlockedAvatars: string[];
  stats: PlayerStats;
}

export interface PlayerStats {
  matchesPlayed: number;
  wins: number;
  losses: number;
  totalScore: number;
  destinationsReached: number;
  objectivesCompleted: number;
  accurateAccusations: number;
  falseAccusations: number;
  favoriteRole: RoleId | null;
  roleCounts: Partial<Record<RoleId, number>>;
  achievements: string[];
}

export interface PublicPlayer {
  id: string;
  nickname: string;
  avatarId: string;
  outfitId: string;
  isHost: boolean;
  isReady: boolean;
  connectionStatus: ConnectionStatus;
  compartment: CompartmentId;
  publicTicketDestination: string;
  ticketNumber: string;
  warnings: number;
  suspicionVotes: number;
  hasFlaggedGuilty: boolean;
  credibility: number;
  hasLuggageItem: boolean;
  joinedAt: number;
}

export interface AnnouncementItem {
  id: string;
  text: string;
  sourceLabel: string;
  createdAt: number;
  stationName: string;
  severity: 'info' | 'warning' | 'alert';
  wasTamperedRevealed?: boolean; // only true after match ends
}

export interface ChatMessage {
  id: string;
  scope: 'train' | 'compartment';
  compartment?: CompartmentId;
  senderId: string | null;
  senderName: string;
  text: string;
  createdAt: number;
  isSystem?: boolean;
  isReaction?: boolean;
}

export interface ActiveStationEvent {
  id: string;
  type:
    | 'ticket_inspection'
    | 'unexpected_announcement'
    | 'power_failure'
    | 'compartment_change'
    | 'lost_luggage'
    | 'delayed_train'
    | 'emergency_stop';
  title: string;
  description: string;
  stationName: string;
  startedAt: number;
  endsAt: number;
  data: {
    claimedByName?: string;
    availableItem?: string;
    skippedStation?: string;
    voteContinue?: number;
    voteInvestigate?: number;
    hasVoted?: boolean;
  };
}

export interface ActiveInvestigation {
  id: string;
  accuserId: string;
  accuserName: string;
  targetId: string;
  targetName: string;
  reason: string;
  defenseStatement: string | null;
  startedAt: number;
  endsAt: number;
  tallies: {
    guilty: number;
    clear: number;
    abstain: number;
  };
  votersCount: number;
  resolved: boolean;
  outcomeText?: string;
}

export interface TradeOfferView {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  cluePreview: string;
  createdAt: number;
}

export interface MatchTimelineItem {
  id: string;
  stationIndex: number;
  stationName: string;
  phase: MatchPhase;
  summary: string;
  timestamp: number;
}

export interface MatchResultPlayer {
  playerId: string;
  nickname: string;
  avatarId: string;
  outfitId: string;
  role: RoleId;
  roleName: string;
  alignment: 'passenger' | 'disruptor' | 'observer';
  trueDestination: string;
  finalTicketDestination: string;
  ticketWasSwapped: boolean;
  destinationReached: boolean;
  objectiveTitle: string;
  objectiveCompleted: boolean;
  warnings: number;
  flaggedGuilty: boolean;
  score: number;
  rank: number;
  isWinner: boolean;
  notes: string[];
}

export interface MatchResults {
  matchId: string;
  roomCode: string;
  roomName: string;
  routeName: string;
  mode: GameMode;
  winningFaction: 'passengers' | 'disruptors' | 'split';
  headline: string;
  endedAt: number;
  players: MatchResultPlayer[];
  timeline: MatchTimelineItem[];
  tamperedAnnouncements: number;
  totalSwaps: number;
  accurateAccusations: number;
}

export interface PublicRoomSummary {
  code: string;
  name: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  minPlayers: number;
  mode: GameMode;
  status: RoomStatus;
  isPrivate: boolean;
  createdAt: number;
}

export interface PublicMatchState {
  matchId: string;
  phase: MatchPhase;
  route: RouteDefinition;
  currentStationIndex: number;
  currentStationName: string;
  nextStationName: string;
  skippedStations: string[];
  progressPercent: number;
  phaseEndsAt: number;
  matchEndsAt: number;
  powerOutageActive: boolean;
  lightsDimmed: boolean;
  announcements: AnnouncementItem[];
  activeEvent: ActiveStationEvent | null;
  activeInvestigation: ActiveInvestigation | null;
  timeline: MatchTimelineItem[];
  publicClues: Array<{ id: string; text: string; sharedBy: string; createdAt: number }>;
  compartmentCounts: Record<CompartmentId, number>;
  roleBalanceSummary: {
    totalParticipants: number;
    disruptorCount: number;
    investigatorCount: number;
    observerCount: number;
    passengerCount: number;
  };
  results: MatchResults | null;
  serverNow: number;
}

export interface PublicRoomState {
  code: string;
  name: string;
  hostId: string;
  isPrivate: boolean;
  status: RoomStatus;
  settings: RoomSettings;
  players: PublicPlayer[];
  chatMessages: ChatMessage[];
  match: PublicMatchState | null;
  canStart: boolean;
  startBlockedReason: string | null;
  serverNow: number;
}

export interface PrivateClue {
  id: string;
  text: string;
  source: string;
  compartment?: CompartmentId;
  createdAt: number;
  shared?: boolean;
}

export interface PrivatePlayerState {
  matchId: string;
  playerId: string;
  role: RoleId;
  roleMeta: RoleMeta;
  trueDestination: string;
  publicTicketDestination: string;
  ticketNumber: string;
  ticketVerifiedStatus: 'unverified' | 'intact' | 'tampered';
  objectiveId: string;
  objectiveTitle: string;
  objectiveDescription: string;
  objectiveProgress: string;
  abilityChargesLeft: number;
  abilityMaxCharges: number;
  accusationsLeft: number;
  hasVotedInInvestigation: boolean;
  hasVotedEmergency: boolean;
  privateClues: PrivateClue[];
  compartmentFeed: Array<{ id: string; text: string; createdAt: number }>;
  incomingTrades: TradeOfferView[];
  fellowDisruptors: Array<{ id: string; nickname: string; roleName: string }>;
  personalNotes: string[];
  luggageItem: { name: string; clueText: string } | null;
}

export interface LeaderboardEntry {
  playerId: string;
  nickname: string;
  avatarId: string;
  wins: number;
  matchesPlayed: number;
  totalScore: number;
  winRate: number;
  favoriteRole: RoleId | null;
  accurateAccusations: number;
}

export interface MatchHighlight {
  matchId: string;
  roomName: string;
  routeName: string;
  mode: GameMode;
  playerCount: number;
  winningFaction: 'passengers' | 'disruptors' | 'split';
  headline: string;
  topPlayerName: string;
  topScore: number;
  endedAt: number;
}

export const QUICK_REACTIONS = [
  'Show ticket!',
  'Who touched the mic?',
  'Check the luggage van.',
  'I trust nobody.',
  'Wrong station?',
  'Stay calm, everyone.',
] as const;

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  mode: 'normal',
  difficulty: 'standard',
  matchDurationMinutes: 8,
  minPlayers: 2,
  maxPlayers: 12,
  powerOutagesEnabled: true,
  ticketSwappingEnabled: true,
  falseAccusationPenalty: true,
  announcementBluffingEnabled: true,
};
