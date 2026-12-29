import { ArrowLeft, Volume2, VolumeX } from 'lucide-react';
import type { LeaderboardEntry, MatchHighlight, RoleId } from '../../shared/gameTypes';
import { COMPARTMENTS, ROLE_META } from '../../shared/gameTypes';
import { AvatarBadge } from './AvatarBadge';

interface LeaderboardViewProps {
  section: 'leaderboard' | 'rules';
  leaderboard: LeaderboardEntry[];
  highlights: MatchHighlight[];
  muted: boolean;
  volume: number;
  onToggleMute: () => void;
  onVolumeChange: (v: number) => void;
  onSwitchSection: (section: 'leaderboard' | 'rules') => void;
  onBack: () => void;
}

export function LeaderboardView({
  section,
  leaderboard,
  highlights,
  muted,
  volume,
  onToggleMute,
  onVolumeChange,
  onSwitchSection,
  onBack,
}: LeaderboardViewProps) {
  return (
    <div className="min-h-screen bg-[#080B12] text-[#F3F4F6] px-5 sm:px-8 py-8">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm text-[#9AA5B4] hover:text-[#F3F4F6]"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>

          <div className="flex items-center gap-1 p-1 bg-[#101722] border border-white/10 rounded-md">
            <button
              type="button"
              onClick={() => onSwitchSection('leaderboard')}
              className={`px-4 py-1.5 rounded text-xs font-semibold ${
                section === 'leaderboard' ? 'bg-[#1F2D42] text-[#F3F4F6]' : 'text-[#9AA5B4] hover:text-[#F3F4F6]'
              }`}
            >
              Leaderboard
            </button>
            <button
              type="button"
              onClick={() => onSwitchSection('rules')}
              className={`px-4 py-1.5 rounded text-xs font-semibold ${
                section === 'rules' ? 'bg-[#1F2D42] text-[#F3F4F6]' : 'text-[#9AA5B4] hover:text-[#F3F4F6]'
              }`}
            >
              Rules & audio
            </button>
          </div>
        </div>

        {section === 'leaderboard' ? (
          <div className="space-y-8">
            <div>
              <p className="text-xs font-mono-tabular text-[#F5B84B] mb-1">Genuine match rankings</p>
              <h1 className="font-display text-4xl font-semibold tracking-wide text-[#F3F4F6]">
                Station leaderboard
              </h1>
            </div>

            {leaderboard.length === 0 ? (
              <div className="bg-[#101722] border border-white/10 rounded-lg p-12 text-center">
                <p className="text-sm font-medium text-[#F3F4F6]">No real match standings yet.</p>
                <p className="mt-2 text-xs text-[#9AA5B4]">
                  Complete a multiplayer journey to record verified wins, scores, and favorite roles here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto bg-[#101722] border border-white/10 rounded-lg">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs text-[#9AA5B4]">
                      <th className="py-3.5 px-4 font-medium">Rank</th>
                      <th className="py-3.5 px-4 font-medium">Passenger</th>
                      <th className="py-3.5 px-4 font-medium">Favorite role</th>
                      <th className="py-3.5 px-4 font-medium text-right">Matches</th>
                      <th className="py-3.5 px-4 font-medium text-right">Wins</th>
                      <th className="py-3.5 px-4 font-medium text-right">Win rate</th>
                      <th className="py-3.5 px-4 font-medium text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {leaderboard.map((entry, idx) => (
                      <tr key={entry.playerId} className="hover:bg-white/[0.02]">
                        <td className="py-3.5 px-4 font-mono-tabular text-[#9AA5B4]">{idx + 1}</td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <AvatarBadge avatarId={entry.avatarId} size="sm" />
                            <span className="font-semibold text-[#F3F4F6]">{entry.nickname}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[#9AA5B4]">
                          {entry.favoriteRole ? ROLE_META[entry.favoriteRole].name : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-[#CBD5E1]">{entry.matchesPlayed}</td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-[#5FBF89]">{entry.wins}</td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-[#CBD5E1]">{entry.winRate}%</td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-[#F5B84B]">
                          {entry.totalScore}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {highlights.length > 0 && (
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#F3F4F6] mb-4">Recent finished trains</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {highlights.map((hl) => (
                    <div key={hl.matchId} className="bg-[#101722] border border-white/10 rounded-lg p-5">
                      <div className="flex items-center justify-between text-xs text-[#9AA5B4] font-mono-tabular">
                        <span>{hl.roomName}</span>
                        <span>{hl.playerCount} passengers</span>
                      </div>
                      <p className="mt-2 text-sm font-medium text-[#F3F4F6]">{hl.headline}</p>
                      <p className="mt-2 text-xs text-[#F5B84B]">
                        Top scorer: {hl.topPlayerName} · {hl.topScore} pts
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            <div>
              <p className="text-xs font-mono-tabular text-[#F5B84B] mb-1">Field manual</p>
              <h1 className="font-display text-4xl font-semibold tracking-wide text-[#F3F4F6]">
                Rules & audio settings
              </h1>
            </div>

            {/* Audio controls */}
            <div className="bg-[#101722] border border-white/10 rounded-lg p-6 flex flex-wrap items-center justify-between gap-6">
              <div>
                <h2 className="text-sm font-semibold text-[#F3F4F6]">Railway sound effects</h2>
                <p className="text-xs text-[#9AA5B4] mt-1">
                  Departure horn, PA announcement chimes, station bell, ticket punch, and track ambience.
                </p>
              </div>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#080B12] border border-white/15 text-xs font-medium text-[#F3F4F6]"
                >
                  {muted ? <VolumeX className="w-4 h-4 text-[#E04B4B]" /> : <Volume2 className="w-4 h-4 text-[#5FBF89]" />}
                  {muted ? 'Muted' : 'Sound on'}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  aria-label="Sound volume"
                  className="w-28 accent-[#F5B84B]"
                />
              </div>
            </div>

            {/* Roles overview */}
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#F3F4F6] mb-4">Modular roles</h2>
              <p className="text-xs text-[#9AA5B4] mb-4">
                Roles scale automatically to the real lobby size. Not every role appears in every match.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(Object.keys(ROLE_META) as RoleId[]).map((roleKey) => {
                  const role = ROLE_META[roleKey];
                  return (
                    <div key={roleKey} className="bg-[#101722] border border-white/10 rounded-lg p-5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={
                            role.alignment === 'disruptor'
                              ? 'text-[#E04B4B]'
                              : role.alignment === 'observer'
                              ? 'text-[#F5B84B]'
                              : 'text-[#5FBF89]'
                          }
                        >
                          {role.alignment === 'disruptor'
                            ? 'Disruptor'
                            : role.alignment === 'observer'
                            ? 'Observer'
                            : 'Passenger side'}
                        </span>
                        <span className="font-mono-tabular text-[#9AA5B4]">
                          Ability: {role.abilityName}
                        </span>
                      </div>
                      <h3 className="mt-1 font-display text-xl font-semibold text-[#F3F4F6]">{role.name}</h3>
                      <p className="mt-1.5 text-xs text-[#CBD5E1] leading-relaxed">{role.shortSummary}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Compartments */}
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#F3F4F6] mb-4">Train compartments</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {COMPARTMENTS.map((comp) => (
                  <div key={comp.id} className="bg-[#101722] border border-white/10 rounded-lg p-4">
                    <div className="text-xs font-mono-tabular text-[#F5B84B]">{comp.coachCode}</div>
                    <h3 className="text-sm font-semibold text-[#F3F4F6] mt-0.5">{comp.name}</h3>
                    <p className="text-xs text-[#9AA5B4] mt-1">{comp.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
