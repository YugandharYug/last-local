import { useState } from 'react';
import { Check, Copy, RotateCcw, Trophy } from 'lucide-react';
import type { MatchResults } from '../../shared/gameTypes';
import { AvatarBadge } from './AvatarBadge';

interface ResultsViewProps {
  results: MatchResults;
  playerId: string;
  isHost: boolean;
  onReturnToLobby: () => void;
  onLeaveRoom: () => void;
}

export function ResultsView({
  results,
  playerId,
  isHost,
  onReturnToLobby,
  onLeaveRoom,
}: ResultsViewProps) {
  const [copied, setCopied] = useState(false);

  const shareSummary = () => {
    const me = results.players.find((p) => p.playerId === playerId);
    const lines = [
      `LAST LOCAL — ${results.routeName} (${results.roomCode})`,
      results.headline,
      me ? `My result: ${me.roleName} · #${me.rank} · ${me.score} pts` : '',
      `Swaps: ${results.totalSwaps} · Forged PA: ${results.tamperedAnnouncements} · Accurate Accusations: ${results.accurateAccusations}`,
    ]
      .filter(Boolean)
      .join('\n');
    void navigator.clipboard?.writeText(lines).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#080B12] text-[#F3F4F6] px-5 sm:px-8 py-10">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="bg-[#101722] border border-white/10 rounded-lg p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-mono-tabular text-[#F5B84B] mb-2">
              Final destination reached · {results.routeName}
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-wide text-[#F3F4F6]">
              {results.headline}
            </h1>
            <p className="mt-3 text-xs font-mono-tabular text-[#9AA5B4]">
              Ticket swaps: {results.totalSwaps}
              <span aria-hidden="true"> · </span>
              Forged announcements: {results.tamperedAnnouncements}
              <span aria-hidden="true"> · </span>
              Accurate accusations: {results.accurateAccusations}
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={shareSummary}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#080B12] border border-white/15 text-xs font-semibold text-[#F3F4F6] hover:border-[#F5B84B]"
            >
              {copied ? <Check className="w-4 h-4 text-[#5FBF89]" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Summary copied' : 'Share result card'}
            </button>
            {isHost ? (
              <button
                type="button"
                onClick={onReturnToLobby}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#F5B84B] text-[#080B12] text-xs font-semibold hover:bg-[#f7c56b]"
              >
                <RotateCcw className="w-4 h-4" />
                Back to lobby
              </button>
            ) : (
              <button
                type="button"
                onClick={onLeaveRoom}
                className="px-5 py-2.5 rounded-md bg-[#1A2639] text-[#F3F4F6] text-xs font-semibold hover:bg-[#243652]"
              >
                Leave room
              </button>
            )}
          </div>
        </div>

        {/* Full Role Reveal Table */}
        <div className="bg-[#101722] border border-white/10 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-white/10 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#F5B84B]" />
            <h2 className="text-sm font-semibold text-[#F3F4F6]">Passenger reveal & scores</h2>
          </div>
          <div className="divide-y divide-white/10">
            {results.players.map((p) => (
              <div
                key={p.playerId}
                className={`p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                  p.playerId === playerId ? 'bg-[#F5B84B]/[0.05]' : ''
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <span className="font-mono-tabular text-sm text-[#9AA5B4] w-5 pt-2 shrink-0">#{p.rank}</span>
                  <AvatarBadge avatarId={p.avatarId} outfitId={p.outfitId} size="md" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#F3F4F6]">{p.nickname}</span>
                      <span
                        className={`text-xs font-medium ${
                          p.alignment === 'disruptor'
                            ? 'text-[#E04B4B]'
                            : p.alignment === 'observer'
                            ? 'text-[#F5B84B]'
                            : 'text-[#5FBF89]'
                        }`}
                      >
                        {p.roleName}
                      </span>
                      {p.isWinner && <span className="text-xs font-mono-tabular text-[#5FBF89]">Winner</span>}
                    </div>
                    <p className="mt-1 text-xs text-[#9AA5B4]">
                      True stop: <span className="text-[#CBD5E1]">{p.trueDestination}</span>
                      {p.ticketWasSwapped && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-[#E04B4B]">Ticket read: {p.finalTicketDestination}</span>
                        </>
                      )}
                      <span aria-hidden="true"> · </span>
                      Objective: {p.objectiveCompleted ? 'Completed' : 'Missed'}
                    </p>
                    {p.notes.length > 0 && (
                      <p className="mt-1.5 text-[11px] text-[#9AA5B4]">{p.notes.join(' · ')}</p>
                    )}
                  </div>
                </div>
                <div className="font-mono-tabular text-2xl font-semibold text-[#F5B84B] shrink-0 md:text-right">
                  {p.score}
                  <span className="text-xs text-[#9AA5B4] ml-1 font-normal">pts</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Match Timeline */}
        <div className="bg-[#101722] border border-white/10 rounded-lg p-6">
          <h2 className="text-sm font-semibold text-[#F3F4F6] mb-4">Journey timeline</h2>
          <div className="space-y-3 max-h-80 overflow-y-auto rail-scroll pr-2">
            {results.timeline.map((item) => (
              <div key={item.id} className="flex items-start gap-3 text-xs border-b border-white/5 pb-2.5 last:border-b-0">
                <span className="font-mono-tabular text-[#F5B84B] w-28 shrink-0">{item.stationName}</span>
                <span className="text-[#CBD5E1]">{item.summary}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
