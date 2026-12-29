import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FastForward,
  LogOut,
  MessageSquare,
  Radio,
  Send,
  ShieldAlert,
  Ticket,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CompartmentId,
  PrivatePlayerState,
  PublicRoomState,
  VoteChoice,
} from '../../shared/gameTypes';
import { COMPARTMENTS, QUICK_REACTIONS } from '../../shared/gameTypes';
import { RAILWAY_ASSETS } from '../constants/assets';
import { AvatarBadge } from './AvatarBadge';
import { RouteMap } from './RouteMap';

interface GameViewProps {
  room: PublicRoomState;
  privateState: PrivatePlayerState;
  playerId: string;
  wsConnected: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onMoveCompartment: (comp: CompartmentId) => void;
  onUseAbility: (payload: { targetId?: string; secondaryTargetId?: string; text?: string }) => void;
  onWarnPlayer: (targetId: string) => void;
  onAccuse: (targetId: string, reason: string) => void;
  onDefend: (text: string) => void;
  onVoteInvestigation: (choice: VoteChoice) => void;
  onClaimLuggage: () => void;
  onEmergencyVote: (choice: 'continue' | 'investigate') => void;
  onShareClue: (clueId: string) => void;
  onOfferTrade: (targetId: string, clueId: string) => void;
  onRespondTrade: (tradeId: string, accept: boolean) => void;
  onAddNote: (text: string) => void;
  onSendChat: (text: string, scope: 'train' | 'compartment', isReaction?: boolean) => void;
  onAdvancePhase: () => void;
  onLeaveRoom: () => void;
}

function formatSecondsLeft(endsAt: number, now: number): string {
  const sec = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function GameView({
  room,
  privateState,
  playerId,
  wsConnected,
  muted,
  onToggleMute,
  onMoveCompartment,
  onUseAbility,
  onWarnPlayer,
  onAccuse,
  onDefend,
  onVoteInvestigation,
  onClaimLuggage,
  onEmergencyVote,
  onShareClue,
  onOfferTrade,
  onRespondTrade,
  onAddNote,
  onSendChat,
  onAdvancePhase,
  onLeaveRoom,
}: GameViewProps) {
  const match = room.match!;
  const isHost = room.hostId === playerId;
  const me = room.players.find((p) => p.id === playerId)!;
  const otherPlayers = room.players.filter((p) => p.id !== playerId);

  const [now, setNow] = useState(Date.now());
  const [revealSecrets, setRevealSecrets] = useState(true);
  const [mobileTab, setMobileTab] = useState<'train' | 'people' | 'intel' | 'chat'>('train');
  const [chatScope, setChatScope] = useState<'train' | 'compartment'>('train');
  const [chatInput, setChatInput] = useState('');
  const [rightTab, setRightTab] = useState<'dossier' | 'feed' | 'notes'>('dossier');
  const [noteInput, setNoteInput] = useState('');

  // Ability modal / inline controls
  const [showAbilityPanel, setShowAbilityPanel] = useState(false);
  const [abilityTargetA, setAbilityTargetA] = useState(otherPlayers[0]?.id ?? '');
  const [abilityTargetB, setAbilityTargetB] = useState(otherPlayers[1]?.id ?? otherPlayers[0]?.id ?? '');
  const [abilityText, setAbilityText] = useState('');

  // Accusation modal
  const [accuseTargetId, setAccuseTargetId] = useState<string | null>(null);
  const [accuseReason, setAccuseReason] = useState('');
  const [defenseInput, setDefenseInput] = useState('');

  // Trade dropdown
  const [tradeTargetByClue, setTradeTargetByClue] = useState<Record<string, string>>({});

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const currentComp = COMPARTMENTS.find((c) => c.id === me.compartment) ?? COMPARTMENTS[0];
  const latestAnnouncement = match.announcements[0];
  const phaseLabel =
    match.phase === 'boarding'
      ? 'Boarding'
      : match.phase === 'journey'
      ? 'In transit'
      : match.phase === 'station_stop'
      ? 'Station stop'
      : match.phase === 'investigation'
      ? 'Investigation'
      : 'Final stop';

  const activeCoachImage =
    me.compartment === 'luggage'
      ? RAILWAY_ASSETS.luggageVan
      : me.compartment === 'conductor'
      ? RAILWAY_ASSETS.conductorDesk
      : me.compartment === 'engine'
      ? RAILWAY_ASSETS.rainyPlatform
      : RAILWAY_ASSETS.coachInterior;

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput.trim(), chatScope, false);
    setChatInput('');
  };

  const submitAbility = (e: React.FormEvent) => {
    e.preventDefault();
    onUseAbility({
      targetId: abilityTargetA || undefined,
      secondaryTargetId: abilityTargetB || undefined,
      text: abilityText.trim() || undefined,
    });
    setAbilityText('');
    setShowAbilityPanel(false);
  };

  const submitAccusation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accuseTargetId) return;
    onAccuse(accuseTargetId, accuseReason.trim() || 'Suspicious ticket behavior.');
    setAccuseTargetId(null);
    setAccuseReason('');
  };

  const ticketMismatch = privateState.publicTicketDestination !== privateState.trueDestination;
  const filteredChat = room.chatMessages.filter((m) =>
    chatScope === 'train' ? m.scope === 'train' : m.scope === 'compartment'
  );

  return (
    <div
      className={`min-h-screen bg-[#080B12] text-[#F3F4F6] flex flex-col ${
        match.powerOutageActive ? 'brightness-90' : ''
      }`}
    >
      {/* Top Compact HUD Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[#0B0F18]/95 backdrop-blur-md border-b border-white/10 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-lg font-bold tracking-[0.12em] text-[#F3F4F6] shrink-0">
            LAST LOCAL
          </span>
          <span className="hidden sm:inline text-xs text-[#9AA5B4] font-mono-tabular truncate">
            {match.currentStationName} → {match.nextStationName}
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs shrink-0">
          <span
            className={`font-medium ${
              match.phase === 'investigation'
                ? 'text-[#E04B4B]'
                : match.phase === 'station_stop'
                ? 'text-[#F5B84B]'
                : 'text-[#5FBF89]'
            }`}
          >
            {phaseLabel}
          </span>
          <span className="font-mono-tabular text-[#F3F4F6] bg-[#101722] border border-white/10 px-2.5 py-1 rounded">
            {formatSecondsLeft(match.phaseEndsAt, now)}
          </span>
          <span
            className={`hidden md:inline-block w-2 h-2 rounded-full ${wsConnected ? 'bg-[#5FBF89]' : 'bg-[#E04B4B]'}`}
            title={wsConnected ? 'Live connection active' : 'Reconnecting'}
          />
          {isHost && (
            <button
              type="button"
              onClick={onAdvancePhase}
              title="Advance to next phase"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/15 text-[#CBD5E1] hover:border-[#F5B84B] hover:text-[#F5B84B]"
            >
              <FastForward className="w-3.5 h-3.5" />
              Next
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="p-1.5 rounded hover:bg-white/10 text-[#CBD5E1]"
          >
            {muted ? <VolumeX className="w-4 h-4 text-[#E04B4B]" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onLeaveRoom}
            aria-label="Leave match"
            className="p-1.5 rounded hover:bg-[#E04B4B]/15 text-[#9AA5B4] hover:text-[#E04B4B]"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Responsive Grid */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 pb-16 lg:pb-0">
        {/* LEFT PANEL: Passengers */}
        <aside
          className={`lg:col-span-3 border-r border-white/10 bg-[#0B101A] flex flex-col min-h-0 ${
            mobileTab === 'people' ? 'block' : 'hidden lg:flex'
          }`}
        >
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#CBD5E1]">Passengers ({room.players.length})</h2>
            <span className="text-[11px] font-mono-tabular text-[#9AA5B4]">
              {match.roleBalanceSummary.disruptorCount} disruptor(s) aboard
            </span>
          </div>
          <div className="flex-1 overflow-y-auto rail-scroll divide-y divide-white/5">
            {room.players.map((p) => {
              const pComp = COMPARTMENTS.find((c) => c.id === p.compartment)?.shortName ?? 'General';
              const isMe = p.id === playerId;
              const isSameCoach = p.compartment === me.compartment;
              return (
                <div key={p.id} className={`p-3.5 ${isMe ? 'bg-[#F5B84B]/[0.05]' : ''}`}>
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarBadge avatarId={p.avatarId} outfitId={p.outfitId} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#F3F4F6] truncate">{p.nickname}</span>
                          {isMe && <span className="text-[10px] text-[#F5B84B]">You</span>}
                        </div>
                        <div className="text-[11px] text-[#9AA5B4] truncate">
                          {match.powerOutageActive && !isMe && !isSameCoach ? 'Hidden (dark)' : pComp}
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono-tabular">{p.ticketNumber}</span>
                        </div>
                      </div>
                    </div>
                    {p.hasFlaggedGuilty && (
                      <span className="text-[10px] font-semibold text-[#E04B4B] shrink-0">Flagged</span>
                    )}
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#9AA5B4]">
                    <span className="truncate">
                      Ticket: <span className="text-[#CBD5E1]">{p.publicTicketDestination}</span>
                    </span>
                    <span className="font-mono-tabular shrink-0">Trust {p.credibility}</span>
                  </div>

                  {p.warnings > 0 && (
                    <div className="mt-1 text-[10px] text-[#F5B84B]">
                      {p.warnings} conductor warning(s)
                    </div>
                  )}

                  {!isMe && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {privateState.role === 'conductor' && (
                        <button
                          type="button"
                          onClick={() => onWarnPlayer(p.id)}
                          className="px-2 py-1 text-[10px] rounded bg-[#152031] border border-white/10 text-[#F5B84B] hover:border-[#F5B84B]"
                        >
                          Warn
                        </button>
                      )}
                      {privateState.accusationsLeft > 0 && !match.activeInvestigation && match.phase !== 'boarding' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAccuseTargetId(p.id);
                            setAccuseReason('');
                          }}
                          className="px-2 py-1 text-[10px] rounded bg-[#152031] border border-white/10 text-[#E04B4B] hover:border-[#E04B4B]"
                        >
                          Accuse
                        </button>
                      )}
                      {privateState.role === 'conductor' && privateState.abilityChargesLeft > 0 && match.phase !== 'boarding' && (
                        <button
                          type="button"
                          onClick={() => onUseAbility({ targetId: p.id })}
                          className="px-2 py-1 text-[10px] rounded bg-[#152031] border border-white/10 text-[#5FBF89] hover:border-[#5FBF89]"
                        >
                          Inspect
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* CENTER STAGE: Train Coach, Route, Announcements, Events & Investigation */}
        <main
          className={`lg:col-span-5 flex flex-col min-h-0 overflow-y-auto rail-scroll p-4 space-y-4 ${
            mobileTab === 'train' ? 'block' : 'hidden lg:flex'
          }`}
        >
          {/* Boarding Phase Reveal Banner */}
          {match.phase === 'boarding' && (
            <div className="bg-[#121C2B] border border-[#F5B84B]/40 rounded-lg p-4 animate-fade-up">
              <p className="text-xs font-mono-tabular text-[#F5B84B]">Boarding now · Secrets sealed</p>
              <h1 className="font-display text-2xl font-semibold text-[#F3F4F6] mt-0.5">
                You are {privateState.roleMeta.name}
              </h1>
              <p className="text-xs text-[#CBD5E1] mt-1">{privateState.roleMeta.shortSummary}</p>
              <p className="text-xs text-[#5FBF89] mt-2 font-medium">
                Private destination: {privateState.trueDestination} · Departure in {formatSecondsLeft(match.phaseEndsAt, now)}
              </p>
            </div>
          )}

          {/* Live LED Announcement Board */}
          {latestAnnouncement && (
            <div className="bg-[#101722] border border-white/10 rounded-lg px-4 py-3 flex items-start gap-3">
              <Radio
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  latestAnnouncement.severity === 'alert' ? 'text-[#E04B4B]' : 'text-[#F5B84B]'
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#9AA5B4]">
                  <span>{latestAnnouncement.sourceLabel}</span>
                  <span>{latestAnnouncement.stationName}</span>
                </div>
                <p className="text-xs sm:text-sm text-[#F3F4F6] mt-0.5 leading-snug">
                  {latestAnnouncement.text}
                </p>
              </div>
            </div>
          )}

          {/* Coach Viewport */}
          <div className="relative rounded-lg overflow-hidden border border-white/10 bg-[#101722] h-48 sm:h-56 shrink-0">
            <img
              src={activeCoachImage}
              alt={`${currentComp.name} interior late at night`}
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover transition-all duration-500 ${
                match.powerOutageActive ? 'opacity-25 grayscale' : 'opacity-80 animate-train-sway'
              }`}
            />
            {match.powerOutageActive && (
              <div className="absolute inset-0 bg-[#080B12]/70 animate-tube-flicker pointer-events-none" />
            )}
            {!match.powerOutageActive && match.phase === 'journey' && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="animate-light-pass w-1/4 h-full bg-gradient-to-r from-transparent via-[#F5B84B]/20 to-transparent" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#080B12] via-[#080B12]/35 to-transparent" />

            <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
              <div>
                <div className="font-mono-tabular text-[11px] text-[#F5B84B]">
                  Coach {currentComp.coachCode}
                  {match.powerOutageActive ? ' · Power outage' : ''}
                </div>
                <h2 className="font-display text-2xl font-semibold text-[#F3F4F6] leading-tight">
                  {currentComp.name}
                </h2>
                <p className="text-[11px] text-[#CBD5E1]">{currentComp.perks}</p>
              </div>
              <div className="text-right text-[11px] font-mono-tabular text-[#CBD5E1] shrink-0">
                {match.compartmentCounts[me.compartment]} inside
              </div>
            </div>
          </div>

          {/* Interactive 5-Compartment Selector */}
          <div className="grid grid-cols-5 gap-1.5">
            {COMPARTMENTS.map((comp) => {
              const active = me.compartment === comp.id;
              return (
                <button
                  key={comp.id}
                  type="button"
                  onClick={() => onMoveCompartment(comp.id)}
                  className={`py-2.5 px-1.5 rounded-md border text-center transition-colors min-h-[54px] ${
                    active
                      ? 'bg-[#1A2639] border-[#F5B84B] text-[#F3F4F6]'
                      : 'bg-[#101722] border-white/10 text-[#9AA5B4] hover:border-white/25 hover:text-[#F3F4F6]'
                  }`}
                >
                  <div className="font-mono-tabular text-[10px] text-[#F5B84B]">{comp.coachCode}</div>
                  <div className="text-[11px] font-medium truncate mt-0.5">{comp.shortName}</div>
                  <div className="text-[10px] text-[#64748B] font-mono-tabular">
                    {match.compartmentCounts[comp.id]}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Station Stop Event */}
          {match.activeEvent && (
            <div className="bg-[#121C2B] border border-[#F5B84B]/35 rounded-lg p-4 space-y-3 animate-fade-up">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-mono-tabular text-[#F5B84B]">
                    Station event · {match.activeEvent.stationName}
                  </span>
                  <h3 className="font-display text-xl font-semibold text-[#F3F4F6]">
                    {match.activeEvent.title}
                  </h3>
                </div>
                <AlertTriangle className="w-5 h-5 text-[#F5B84B] shrink-0" />
              </div>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">{match.activeEvent.description}</p>

              {match.activeEvent.type === 'lost_luggage' && !match.activeEvent.data.claimedByName && (
                <button
                  type="button"
                  onClick={onClaimLuggage}
                  className="px-4 py-2 rounded-md bg-[#F5B84B] text-[#080B12] text-xs font-semibold hover:bg-[#f7c56b]"
                >
                  {me.compartment === 'luggage'
                    ? `Claim ${match.activeEvent.data.availableItem ?? 'luggage'}`
                    : 'Move to Luggage Van (LV-2) to claim'}
                </button>
              )}
              {match.activeEvent.type === 'lost_luggage' && match.activeEvent.data.claimedByName && (
                <p className="text-xs text-[#5FBF89]">
                  Claimed by {match.activeEvent.data.claimedByName}.
                </p>
              )}

              {match.activeEvent.type === 'emergency_stop' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={privateState.hasVotedEmergency}
                    onClick={() => onEmergencyVote('continue')}
                    className="px-3.5 py-2 rounded-md bg-[#1A2639] border border-white/15 text-xs font-medium text-[#F3F4F6] hover:border-[#5FBF89] disabled:opacity-50"
                  >
                    Continue ({match.activeEvent.data.voteContinue ?? 0})
                  </button>
                  <button
                    type="button"
                    disabled={privateState.hasVotedEmergency}
                    onClick={() => onEmergencyVote('investigate')}
                    className="px-3.5 py-2 rounded-md bg-[#1A2639] border border-white/15 text-xs font-medium text-[#F5B84B] hover:border-[#F5B84B] disabled:opacity-50"
                  >
                    Investigate ({match.activeEvent.data.voteInvestigate ?? 0})
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Active Investigation Panel */}
          {match.activeInvestigation && !match.activeInvestigation.resolved && (
            <div className="bg-[#1B1218] border border-[#E04B4B]/50 rounded-lg p-4 space-y-3 animate-fade-up">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-mono-tabular text-[#E04B4B]">Formal investigation</span>
                  <h3 className="font-display text-xl font-semibold text-[#F3F4F6]">
                    {match.activeInvestigation.accuserName} accused {match.activeInvestigation.targetName}
                  </h3>
                </div>
                <ShieldAlert className="w-5 h-5 text-[#E04B4B] shrink-0" />
              </div>
              <p className="text-xs text-[#E5E7EB]">"{match.activeInvestigation.reason}"</p>

              {match.activeInvestigation.defenseStatement ? (
                <div className="text-xs text-[#CBD5E1] bg-[#080B12]/60 border border-white/10 rounded px-3 py-2">
                  <span className="text-[#F5B84B] font-semibold">Defense: </span>
                  {match.activeInvestigation.defenseStatement}
                </div>
              ) : match.activeInvestigation.targetId === playerId ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!defenseInput.trim()) return;
                    onDefend(defenseInput.trim());
                    setDefenseInput('');
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    maxLength={180}
                    value={defenseInput}
                    onChange={(e) => setDefenseInput(e.target.value)}
                    placeholder="Defend yourself to the train..."
                    className="flex-1 px-3 py-2 rounded bg-[#080B12] border border-white/15 text-xs text-[#F3F4F6]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded bg-[#F5B84B] text-[#080B12] text-xs font-semibold"
                  >
                    Defend
                  </button>
                </form>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={privateState.hasVotedInInvestigation}
                  onClick={() => onVoteInvestigation('guilty')}
                  className="px-4 py-2 rounded bg-[#E04B4B] text-[#F3F4F6] text-xs font-semibold disabled:opacity-45"
                >
                  Vote guilty ({match.activeInvestigation.tallies.guilty})
                </button>
                <button
                  type="button"
                  disabled={privateState.hasVotedInInvestigation}
                  onClick={() => onVoteInvestigation('clear')}
                  className="px-4 py-2 rounded bg-[#5FBF89] text-[#080B12] text-xs font-semibold disabled:opacity-45"
                >
                  Clear ({match.activeInvestigation.tallies.clear})
                </button>
                <button
                  type="button"
                  disabled={privateState.hasVotedInInvestigation}
                  onClick={() => onVoteInvestigation('abstain')}
                  className="px-4 py-2 rounded bg-[#1A2639] text-[#CBD5E1] text-xs font-medium disabled:opacity-45"
                >
                  Abstain ({match.activeInvestigation.tallies.abstain})
                </button>
              </div>
              {privateState.hasVotedInInvestigation && (
                <p className="text-[11px] text-[#9AA5B4]">Your vote is sealed. Waiting for remaining passengers.</p>
              )}
            </div>
          )}

          {/* Role Ability Controls */}
          <div className="bg-[#101722] border border-white/10 rounded-lg p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#F3F4F6]">{privateState.roleMeta.abilityName}</div>
                <div className="text-[11px] text-[#9AA5B4]">{privateState.roleMeta.abilityHint}</div>
              </div>
              <button
                type="button"
                disabled={privateState.abilityChargesLeft <= 0 || match.phase === 'boarding'}
                onClick={() => {
                  if (
                    privateState.role === 'ordinary_passenger' ||
                    privateState.role === 'witness' ||
                    privateState.role === 'phantom_boarder'
                  ) {
                    onUseAbility({});
                  } else {
                    setShowAbilityPanel((prev) => !prev);
                  }
                }}
                className="px-3.5 py-2 rounded-md bg-[#F5B84B] text-[#080B12] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-40"
              >
                Use ({privateState.abilityChargesLeft}/{privateState.abilityMaxCharges})
              </button>
            </div>

            {showAbilityPanel && (
              <form onSubmit={submitAbility} className="mt-4 pt-4 border-t border-white/10 space-y-3">
                {privateState.role === 'secret_manipulator' ? (
                  <div>
                    <label className="block text-[11px] text-[#CBD5E1] mb-1">Forged announcement message</label>
                    <input
                      type="text"
                      maxLength={180}
                      value={abilityText}
                      onChange={(e) => setAbilityText(e.target.value)}
                      placeholder="e.g. Notice: Ticket audit moved to Luggage Van."
                      className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/15 text-xs text-[#F3F4F6]"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#CBD5E1] mb-1">Target passenger</label>
                      <select
                        value={abilityTargetA}
                        onChange={(e) => setAbilityTargetA(e.target.value)}
                        className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/15 text-xs text-[#F3F4F6]"
                      >
                        {otherPlayers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nickname}
                          </option>
                        ))}
                      </select>
                    </div>
                    {privateState.role === 'ticket_swapper' && (
                      <div>
                        <label className="block text-[11px] text-[#CBD5E1] mb-1">Swap with</label>
                        <select
                          value={abilityTargetB}
                          onChange={(e) => setAbilityTargetB(e.target.value)}
                          className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/15 text-xs text-[#F3F4F6]"
                        >
                          {otherPlayers.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.nickname}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded bg-[#F5B84B] text-[#080B12] text-xs font-semibold"
                  >
                    Confirm action
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAbilityPanel(false)}
                    className="px-3 py-1.5 rounded text-xs text-[#9AA5B4] hover:text-[#F3F4F6]"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Route Map */}
          <div className="bg-[#101722] border border-white/10 rounded-lg p-4">
            <RouteMap
              route={match.route}
              currentStationIndex={match.currentStationIndex}
              skippedStations={match.skippedStations}
              trueDestination={revealSecrets ? privateState.trueDestination : undefined}
              publicTicketDestination={privateState.publicTicketDestination}
              compact
            />
          </div>
        </main>

        {/* RIGHT PANEL: Private Dossier, Announcements & Chat */}
        <aside
          className={`lg:col-span-4 border-l border-white/10 bg-[#0B101A] flex flex-col min-h-0 ${
            mobileTab === 'intel' || mobileTab === 'chat' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Right Top Tabs */}
          <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {([
                { id: 'dossier', label: 'My ticket' },
                { id: 'feed', label: 'Events' },
                { id: 'notes', label: 'Notes' },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRightTab(t.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded ${
                    rightTab === t.id ? 'bg-[#1A2639] text-[#F3F4F6]' : 'text-[#9AA5B4] hover:text-[#F3F4F6]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setRevealSecrets((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-[#9AA5B4] hover:text-[#F5B84B]"
              title="Hide or show private card"
            >
              {revealSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {revealSecrets ? 'Hide' : 'Reveal'}
            </button>
          </div>

          {/* Scrollable Intel Area */}
          <div
            className={`flex-1 overflow-y-auto rail-scroll p-4 space-y-4 min-h-0 ${
              mobileTab === 'chat' ? 'hidden lg:block' : 'block'
            }`}
          >
            {rightTab === 'dossier' && (
              <>
                <div className="bg-[#101722] border border-white/10 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono-tabular text-[#F5B84B]">
                      <Ticket className="w-3.5 h-3.5" />
                      {privateState.ticketNumber}
                    </span>
                    <span className="text-[11px] text-[#9AA5B4]">
                      Accusations left: {privateState.accusationsLeft}
                    </span>
                  </div>

                  {revealSecrets ? (
                    <>
                      <div>
                        <div className="text-[11px] text-[#9AA5B4]">Secret role</div>
                        <div className="font-display text-xl font-semibold text-[#F3F4F6]">
                          {privateState.roleMeta.name}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-white/10">
                        <div>
                          <div className="text-[10px] text-[#9AA5B4]">True destination</div>
                          <div className="font-semibold text-[#5FBF89]">{privateState.trueDestination}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#9AA5B4]">Public ticket face</div>
                          <div className={`font-semibold ${ticketMismatch ? 'text-[#E04B4B]' : 'text-[#F3F4F6]'}`}>
                            {privateState.publicTicketDestination}
                          </div>
                        </div>
                      </div>
                      <div className="pt-2 border-t border-white/10">
                        <div className="text-[10px] text-[#9AA5B4]">Secret objective</div>
                        <div className="text-xs font-semibold text-[#F3F4F6] mt-0.5">
                          {privateState.objectiveTitle}
                        </div>
                        <p className="text-[11px] text-[#CBD5E1] mt-1 leading-relaxed">
                          {privateState.objectiveDescription}
                        </p>
                        <div className="text-[11px] font-mono-tabular text-[#F5B84B] mt-1.5">
                          {privateState.objectiveProgress}
                        </div>
                      </div>
                      {privateState.fellowDisruptors.length > 0 && (
                        <div className="pt-2 border-t border-white/10 text-[11px] text-[#E04B4B]">
                          Fellow disruptor(s):{' '}
                          {privateState.fellowDisruptors.map((d) => `${d.nickname} (${d.roleName})`).join(', ')}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-[#9AA5B4] py-4 text-center">
                      Private ticket hidden. Click Reveal when no one is looking.
                    </p>
                  )}
                </div>

                {/* Incoming Trade Offers */}
                {privateState.incomingTrades.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-[#F5B84B]">Incoming clue trades</h3>
                    {privateState.incomingTrades.map((t) => (
                      <div key={t.id} className="bg-[#121C2B] border border-[#F5B84B]/30 rounded-md p-3 text-xs">
                        <p className="text-[#F3F4F6]">
                          <span className="font-semibold">{t.fromName}</span> offered to exchange a private clue.
                        </p>
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            onClick={() => onRespondTrade(t.id, true)}
                            className="px-3 py-1 rounded bg-[#5FBF89] text-[#080B12] font-semibold"
                          >
                            Accept trade
                          </button>
                          <button
                            type="button"
                            onClick={() => onRespondTrade(t.id, false)}
                            className="px-3 py-1 rounded bg-[#1A2639] text-[#9AA5B4]"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Private Clues */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-[#CBD5E1]">Private clues ({privateState.privateClues.length})</h3>
                  {privateState.privateClues.map((clue) => (
                    <div key={clue.id} className="bg-[#101722] border border-white/10 rounded-md p-3 text-xs">
                      <div className="flex items-center justify-between text-[10px] text-[#F5B84B] font-mono-tabular mb-1">
                        <span>{clue.source}</span>
                        {clue.shared && <span className="text-[#5FBF89]">Shared publicly</span>}
                      </div>
                      <p className="text-[#E5E7EB] leading-relaxed">{clue.text}</p>
                      {!clue.shared && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onShareClue(clue.id)}
                            className="px-2 py-1 rounded bg-[#1A2639] text-[10px] font-medium text-[#CBD5E1] hover:text-[#F5B84B]"
                          >
                            Share publicly
                          </button>
                          {otherPlayers.length > 0 && (
                            <div className="flex items-center gap-1">
                              <select
                                value={tradeTargetByClue[clue.id] ?? otherPlayers[0].id}
                                onChange={(e) =>
                                  setTradeTargetByClue((prev) => ({ ...prev, [clue.id]: e.target.value }))
                                }
                                className="px-1.5 py-1 rounded bg-[#080B12] border border-white/10 text-[10px] text-[#CBD5E1]"
                              >
                                {otherPlayers.map((op) => (
                                  <option key={op.id} value={op.id}>
                                    {op.nickname}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  onOfferTrade(tradeTargetByClue[clue.id] ?? otherPlayers[0].id, clue.id)
                                }
                                className="px-2 py-1 rounded bg-[#1A2639] text-[10px] font-medium text-[#5FBF89]"
                              >
                                Trade
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {rightTab === 'feed' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-semibold text-[#CBD5E1] mb-2">Shared clues & outcomes</h3>
                  <div className="space-y-2">
                    {match.publicClues.length === 0 ? (
                      <p className="text-xs text-[#64748B]">No clues shared publicly yet.</p>
                    ) : (
                      match.publicClues.map((c) => (
                        <div key={c.id} className="bg-[#101722] border border-white/10 rounded p-2.5 text-xs">
                          <span className="text-[#F5B84B] font-semibold mr-1.5">{c.sharedBy}:</span>
                          <span className="text-[#E5E7EB]">{c.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-[#CBD5E1] mb-2">Compartment whispers</h3>
                  <div className="space-y-1.5 text-xs text-[#9AA5B4]">
                    {privateState.compartmentFeed.map((cf) => (
                      <div key={cf.id} className="border-b border-white/5 pb-1.5">
                        {cf.text}
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-[#CBD5E1] mb-2">Announcement log</h3>
                  <div className="space-y-2">
                    {match.announcements.slice(0, 8).map((a) => (
                      <div key={a.id} className="text-xs text-[#CBD5E1] border-b border-white/5 pb-2">
                        <div className="text-[10px] font-mono-tabular text-[#9AA5B4]">
                          {a.stationName} · {a.sourceLabel}
                        </div>
                        <p className="mt-0.5">{a.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {rightTab === 'notes' && (
              <div className="space-y-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!noteInput.trim()) return;
                    onAddNote(noteInput.trim());
                    setNoteInput('');
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    maxLength={120}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Jot down a suspicion..."
                    className="flex-1 px-3 py-2 rounded bg-[#101722] border border-white/15 text-xs text-[#F3F4F6]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded bg-[#1A2639] text-xs font-semibold text-[#F5B84B]"
                  >
                    Save
                  </button>
                </form>
                <div className="space-y-2 text-xs text-[#CBD5E1]">
                  {privateState.personalNotes.length === 0 ? (
                    <p className="text-[#64748B]">Private scratchpad — only you can see these notes.</p>
                  ) : (
                    privateState.personalNotes.map((n, i) => (
                      <div key={`${i}-${n}`} className="bg-[#101722] border border-white/10 rounded p-2.5">
                        {n}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Persistent Train / Compartment Chat */}
          <div
            className={`border-t border-white/10 bg-[#080B12] flex flex-col ${
              mobileTab === 'chat' ? 'flex-1' : 'h-64 shrink-0'
            }`}
          >
            <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setChatScope('train')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                    chatScope === 'train' ? 'bg-[#1A2639] text-[#F5B84B]' : 'text-[#9AA5B4]'
                  }`}
                >
                  All coaches
                </button>
                <button
                  type="button"
                  onClick={() => setChatScope('compartment')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                    chatScope === 'compartment' ? 'bg-[#1A2639] text-[#5FBF89]' : 'text-[#9AA5B4]'
                  }`}
                >
                  {currentComp.shortName} only
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto rail-scroll px-3 py-2 space-y-1.5 text-xs">
              {filteredChat.length === 0 ? (
                <p className="text-[#64748B]">
                  {chatScope === 'compartment'
                    ? `Quiet inside ${currentComp.name}. Only players here can read coach whispers.`
                    : 'Share sightings, defend your alibi, or call bluffs.'}
                </p>
              ) : (
                filteredChat.map((m) => (
                  <div key={m.id} className={m.isSystem ? 'text-[#9AA5B4] italic' : 'text-[#E5E7EB]'}>
                    {!m.isSystem && (
                      <span
                        className={`font-semibold mr-1.5 ${
                          m.scope === 'compartment' ? 'text-[#5FBF89]' : 'text-[#F5B84B]'
                        }`}
                      >
                        {m.senderName}:
                      </span>
                    )}
                    <span>{m.text}</span>
                  </div>
                ))
              )}
            </div>

            {/* Quick reactions */}
            <div className="px-2.5 py-1.5 flex items-center gap-1 overflow-x-auto rail-scroll border-t border-white/5">
              {QUICK_REACTIONS.map((rx) => (
                <button
                  key={rx}
                  type="button"
                  onClick={() => onSendChat(rx, chatScope, true)}
                  className="px-2 py-1 rounded bg-[#101722] border border-white/10 text-[10px] text-[#CBD5E1] whitespace-nowrap shrink-0 hover:border-[#F5B84B]"
                >
                  {rx}
                </button>
              ))}
            </div>

            <form onSubmit={submitChat} className="p-2.5 flex gap-2 border-t border-white/10">
              <input
                type="text"
                maxLength={220}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={chatScope === 'compartment' ? `Whisper in ${currentComp.shortName}...` : 'Message the whole train...'}
                className="flex-1 px-3 py-2 rounded-md bg-[#101722] border border-white/15 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#F5B84B]"
              />
              <button
                type="submit"
                aria-label="Send message"
                className="px-3 py-2 rounded-md bg-[#F5B84B] text-[#080B12] hover:bg-[#f7c56b]"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </aside>
      </div>

      {/* Accusation Modal */}
      {accuseTargetId && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={submitAccusation}
            className="w-full max-w-md bg-[#101722] border border-[#E04B4B]/40 rounded-lg p-6 space-y-4"
          >
            <div>
              <span className="text-xs font-mono-tabular text-[#E04B4B]">Formal accusation</span>
              <h3 className="font-display text-2xl font-semibold text-[#F3F4F6] mt-0.5">
                Accuse {room.players.find((p) => p.id === accuseTargetId)?.nickname}
              </h3>
              <p className="text-xs text-[#9AA5B4] mt-1">
                Wrongly accusing an innocent passenger costs trust standing and score.
              </p>
            </div>
            <div>
              <label className="block text-xs text-[#CBD5E1] mb-1.5">State your reason</label>
              <input
                type="text"
                required
                maxLength={180}
                value={accuseReason}
                onChange={(e) => setAccuseReason(e.target.value)}
                placeholder="e.g. Ticket stamp changed right after Mill Road"
                className="w-full px-3 py-2.5 rounded-md bg-[#080B12] border border-white/15 text-sm text-[#F3F4F6]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAccuseTargetId(null)}
                className="px-4 py-2 rounded-md text-xs text-[#9AA5B4] hover:text-[#F3F4F6]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#E04B4B] text-[#F3F4F6] text-xs font-semibold"
              >
                Call investigation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Bottom Navigation (compact <=10% viewport height) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-[#0B0F18]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-4">
        {([
          { id: 'train', label: 'Train', icon: Radio },
          { id: 'people', label: 'People', icon: Users },
          { id: 'intel', label: 'Ticket', icon: Ticket },
          { id: 'chat', label: 'Chat', icon: MessageSquare },
        ] as const).map((tab) => {
          const Icon = tab.icon;
          const active = mobileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-[#F5B84B]' : 'text-[#9AA5B4]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
