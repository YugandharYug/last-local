import { ArrowRight, Compass, KeyRound, ShieldAlert, Radio, Users } from 'lucide-react';
import type { LeaderboardEntry, MatchHighlight, PlayerIdentity } from '../../shared/gameTypes';
import { MODE_META, ROLE_META } from '../../shared/gameTypes';
import { RAILWAY_ASSETS } from '../constants/assets';
import { AvatarBadge } from './AvatarBadge';

interface LandingPageProps {
  identity: PlayerIdentity | null;
  leaderboard: LeaderboardEntry[];
  highlights: MatchHighlight[];
  onPlayNow: () => void;
  onCreateRoom: () => void;
  onOpenLeaderboard: () => void;
  onOpenRules: () => void;
}

export function LandingPage({
  identity,
  leaderboard,
  highlights,
  onPlayNow,
  onCreateRoom,
  onOpenLeaderboard,
  onOpenRules,
}: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#080B12] text-[#F3F4F6]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-16 bg-[#080B12]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-6xl mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-[0.12em] text-[#F3F4F6] whitespace-nowrap shrink-0"
          >
            LAST LOCAL
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm text-[#9AA5B4]">
            <a href="#how-to-play" className="hover:text-[#F3F4F6] transition-colors whitespace-nowrap shrink-0">
              How to play
            </a>
            <a href="#features" className="hover:text-[#F3F4F6] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="hover:text-[#F3F4F6] transition-colors whitespace-nowrap shrink-0"
            >
              Leaderboard
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="hover:text-[#F3F4F6] transition-colors whitespace-nowrap shrink-0"
            >
              Rules
            </button>
          </nav>

          <button
            type="button"
            onClick={onPlayNow}
            className="px-4 py-2 text-sm font-semibold bg-[#F5B84B] text-[#080B12] rounded-md hover:bg-[#f7c56b] transition-colors whitespace-nowrap shrink-0"
          >
            {identity ? 'Join train' : 'Play now'}
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="relative min-h-[78vh] flex items-end overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 bg-gradient-to-br from-[#080B12] via-[#101722] to-[#121C2B]" />
        <img
          src={RAILWAY_ASSETS.heroTrain}
          alt="Late-night local train arriving at a rainy railway platform under amber headlights"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-70"
        />
        {/* Subtle passing window light sweep */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="animate-light-pass w-1/3 h-full bg-gradient-to-r from-transparent via-[#F5B84B]/15 to-transparent" />
        </div>
        {/* Measured scrim for crisp WCAG AA contrast */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#080B12] via-[#080B12]/65 to-[#080B12]/25" />

        <div className="relative z-10 w-full max-w-6xl mx-auto px-5 sm:px-8 pt-24 pb-16 sm:pb-20">
          <p className="font-mono-tabular text-xs sm:text-sm text-[#F5B84B] tracking-wide mb-4">
            Train 01:05 Down · Late-night multiplayer deduction
          </p>
          <h1 className="font-display text-5xl sm:text-7xl font-bold tracking-[0.04em] leading-[0.98] text-[#F3F4F6] max-w-2xl [text-wrap:balance]">
            LAST LOCAL
          </h1>
          <p className="mt-4 text-xl sm:text-2xl font-medium text-[#E5E7EB] max-w-xl [text-wrap:balance]">
            Everyone has a destination. Nobody tells the truth.
          </p>
          <p className="mt-4 text-sm sm:text-base text-[#CBD5E1] max-w-xl leading-relaxed">
            Board a fictional midnight commuter train with friends or strangers. Guard your private ticket,
            move between dimly lit coaches, question suspicious announcements, and reach your true stop
            before someone rewrites your story.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onPlayNow}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-md bg-[#F5B84B] text-[#080B12] font-semibold text-sm hover:bg-[#f7c56b] transition-colors whitespace-nowrap shrink-0"
            >
              Play now
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onCreateRoom}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-md bg-[#121C2B]/90 text-[#F3F4F6] border border-white/20 font-semibold text-sm hover:bg-[#1B2A40] transition-colors whitespace-nowrap shrink-0"
            >
              Create room
            </button>
          </div>
          <p className="mt-5 text-xs text-[#9AA5B4]">
            Browser only · No downloads · Invite link or room code · Adapts dynamically to any group size
          </p>
        </div>
      </section>

      {/* How To Play */}
      <section id="how-to-play" className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-24 border-b border-white/10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-mono-tabular text-[#F5B84B] mb-2">How the journey unfolds</p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-wide text-[#F3F4F6] [text-wrap:balance]">
              Three moves separate arrival from betrayal
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#CBD5E1] leading-relaxed">
              Every match reshuffles the route, hidden roles, and clues across your actual lobby count.
              No fixed player quota blocks your group from departing.
            </p>

            <div className="mt-8 space-y-6 divide-y divide-white/10">
              <div className="pt-0">
                <h3 className="font-semibold text-[#F3F4F6] text-base">01. Board with a secret ticket</h3>
                <p className="mt-1.5 text-sm text-[#9AA5B4] leading-relaxed">
                  Receive a private role, real destination, personal objective, and asymmetric clues sent only to your browser.
                </p>
              </div>
              <div className="pt-6">
                <h3 className="font-semibold text-[#F3F4F6] text-base">02. Move coaches and survive stops</h3>
                <p className="mt-1.5 text-sm text-[#9AA5B4] leading-relaxed">
                  Shift between General, Reserved, Luggage, Conductor Cabin, and Engine coaches as outages, inspections, and lost bags shake the train.
                </p>
              </div>
              <div className="pt-6">
                <h3 className="font-semibold text-[#F3F4F6] text-base">03. Accuse carefully and reach your stop</h3>
                <p className="mt-1.5 text-sm text-[#9AA5B4] leading-relaxed">
                  Compare alibis, expose ticket swaps, and call formal votes. False accusations cost credibility and score.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 relative rounded-lg overflow-hidden bg-[#101722] border border-white/10 min-h-[320px]">
            <img
              src={RAILWAY_ASSETS.conductorDesk}
              alt="Vintage brass ticket puncher, cardboard tickets, manifest ledger, and amber lantern"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#080B12]/90 via-transparent to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 text-xs text-[#E5E7EB]">
              <span className="font-mono-tabular text-[#F5B84B]">Public vs private</span>
              <span aria-hidden="true"> · </span>
              <span>Other passengers only see your coach location and stamped ticket face — never your true destination.</span>
            </div>
          </div>
        </div>
      </section>

      {/* Core Game Mechanics */}
      <section id="features" className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-24 border-b border-white/10">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-mono-tabular text-[#F5B84B] mb-2">Built for deduction and comedy</p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-wide text-[#F3F4F6]">
            Not another generic party vote
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="border-t border-white/15 pt-5">
            <KeyRound className="w-5 h-5 text-[#F5B84B] mb-3" />
            <h3 className="font-semibold text-[#F3F4F6]">Ticket misdirection</h3>
            <p className="mt-2 text-sm text-[#9AA5B4] leading-relaxed">
              Ticket Swappers silently trade public ticket destinations mid-journey. Verify your own stub before trusting what everyone reads.
            </p>
          </div>
          <div className="border-t border-white/15 pt-5">
            <Radio className="w-5 h-5 text-[#F5B84B] mb-3" />
            <h3 className="font-semibold text-[#F3F4F6]">Hijacked PA system</h3>
            <p className="mt-2 text-sm text-[#9AA5B4] leading-relaxed">
              Secret Manipulators forge announcements over the station speaker. Spot inconsistencies before the wrong stop clears out.
            </p>
          </div>
          <div className="border-t border-white/15 pt-5">
            <Compass className="w-5 h-5 text-[#F5B84B] mb-3" />
            <h3 className="font-semibold text-[#F3F4F6]">5 isolated coaches</h3>
            <p className="mt-2 text-sm text-[#9AA5B4] leading-relaxed">
              Coach chat, torn stubs, and unclaimed luggage stay private to whoever stands inside that compartment.
            </p>
          </div>
          <div className="border-t border-white/15 pt-5">
            <Users className="w-5 h-5 text-[#F5B84B] mb-3" />
            <h3 className="font-semibold text-[#F3F4F6]">Dynamic lobby scaling</h3>
            <p className="mt-2 text-sm text-[#9AA5B4] leading-relaxed">
              Role counts, clue drops, accusation limits, and event frequency adapt automatically to the actual number of passengers connected.
            </p>
          </div>
        </div>

        {/* Modes strip */}
        <div className="mt-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-5 rounded-lg overflow-hidden bg-[#101722] border border-white/10 min-h-[260px]">
            <img
              src={RAILWAY_ASSETS.luggageVan}
              alt="Dimly lit vintage train luggage van with leather suitcases and brass bulkhead lamp"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6 content-center">
            {(['normal', 'chaos', 'no_trust', 'friends'] as const).map((modeKey) => {
              const mode = MODE_META[modeKey];
              return (
                <div key={modeKey} className="bg-[#101722] border border-white/10 rounded-lg p-5">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#F5B84B] font-mono-tabular mb-1.5">
                    <span>{mode.tagline}</span>
                  </div>
                  <h3 className="font-display text-xl font-semibold tracking-wide text-[#F3F4F6]">{mode.name}</h3>
                  <p className="mt-2 text-sm text-[#9AA5B4] leading-relaxed">{mode.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Real Leaderboard & Highlights (zero fake rows) */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-7">
            <div className="flex items-baseline justify-between gap-4 mb-6">
              <div>
                <p className="text-xs font-mono-tabular text-[#F5B84B] mb-1">Station ledger</p>
                <h2 className="font-display text-3xl font-semibold tracking-wide text-[#F3F4F6]">Leaderboard</h2>
              </div>
              <button
                type="button"
                onClick={onOpenLeaderboard}
                className="text-sm text-[#F5B84B] hover:underline whitespace-nowrap shrink-0"
              >
                View full ledger
              </button>
            </div>

            {leaderboard.length === 0 ? (
              <div className="rounded-lg bg-[#101722] border border-white/10 p-8 text-center">
                <ShieldAlert className="w-6 h-6 text-[#9AA5B4] mx-auto mb-3" />
                <p className="text-sm font-medium text-[#F3F4F6]">No completed journeys recorded yet.</p>
                <p className="mt-1.5 text-xs text-[#9AA5B4]">
                  Rankings populate exclusively from real finished matches. Board the first train to claim the top line.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto border border-white/10 rounded-lg bg-[#101722]">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs text-[#9AA5B4]">
                      <th className="py-3 px-4 font-medium">#</th>
                      <th className="py-3 px-4 font-medium">Passenger</th>
                      <th className="py-3 px-4 font-medium">Favorite role</th>
                      <th className="py-3 px-4 font-medium text-right">Wins</th>
                      <th className="py-3 px-4 font-medium text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {leaderboard.slice(0, 5).map((entry, idx) => (
                      <tr key={entry.playerId} className="hover:bg-white/[0.02]">
                        <td className="py-3 px-4 font-mono-tabular text-[#9AA5B4]">{idx + 1}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <AvatarBadge avatarId={entry.avatarId} size="sm" />
                            <span className="font-medium text-[#F3F4F6]">{entry.nickname}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[#9AA5B4]">
                          {entry.favoriteRole ? ROLE_META[entry.favoriteRole].name : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#5FBF89]">{entry.wins}</td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#F5B84B]">{entry.totalScore}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="lg:col-span-5">
            <div className="mb-6">
              <p className="text-xs font-mono-tabular text-[#F5B84B] mb-1">Recent dispatches</p>
              <h2 className="font-display text-3xl font-semibold tracking-wide text-[#F3F4F6]">Match highlights</h2>
            </div>
            {highlights.length === 0 ? (
              <div className="rounded-lg bg-[#101722] border border-white/10 p-8 text-center">
                <p className="text-sm font-medium text-[#F3F4F6]">The platform board is quiet.</p>
                <p className="mt-1.5 text-xs text-[#9AA5B4]">
                  Real outcomes from public and private journeys appear here once a train reaches its final stop.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {highlights.slice(0, 4).map((hl) => (
                  <div key={hl.matchId} className="rounded-lg bg-[#101722] border border-white/10 p-4">
                    <div className="flex items-center justify-between text-xs text-[#9AA5B4] font-mono-tabular">
                      <span>{hl.routeName}</span>
                      <span>{hl.playerCount} players</span>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-[#F3F4F6]">{hl.headline}</p>
                    <p className="mt-2 text-xs text-[#F5B84B]">
                      Top passenger: {hl.topPlayerName} · {hl.topScore} pts
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-[#0B0F18] py-8 px-5 sm:px-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#9AA5B4]">
          <span className="font-display tracking-[0.14em] text-[#F3F4F6]">LAST LOCAL</span>
          <span>Fictional railway mystery · All game actions validated server-side</span>
          <div className="flex items-center gap-4">
            <button type="button" onClick={onPlayNow} className="hover:text-[#F3F4F6]">
              Play
            </button>
            <button type="button" onClick={onOpenRules} className="hover:text-[#F3F4F6]">
              Rules
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
