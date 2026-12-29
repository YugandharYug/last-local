import { useState } from 'react';
import { ArrowLeft, Award, LogOut } from 'lucide-react';
import type { MatchResults, PlayerIdentity } from '../../shared/gameTypes';
import { AVATAR_OPTIONS, OUTFIT_OPTIONS, ROLE_META } from '../../shared/gameTypes';
import { AvatarBadge } from './AvatarBadge';

interface IdentityViewProps {
  identity: PlayerIdentity | null;
  history: MatchResults[];
  onGuestSubmit: (payload: { nickname: string; avatarId: string; outfitId: string }) => Promise<void>;
  onRegister: (payload: { username: string; password: string; nickname: string; avatarId: string; outfitId: string }) => Promise<void>;
  onLogin: (payload: { username: string; password: string }) => Promise<void>;
  onLogout: () => Promise<void>;
  onBack: () => void;
  onContinueToRooms: () => void;
}

export function IdentityView({
  identity,
  history,
  onGuestSubmit,
  onRegister,
  onLogin,
  onLogout,
  onBack,
  onContinueToRooms,
}: IdentityViewProps) {
  const [tab, setTab] = useState<'guest' | 'register' | 'login'>('guest');
  const [nickname, setNickname] = useState(identity?.nickname ?? '');
  const [avatarId, setAvatarId] = useState(identity?.avatarId ?? AVATAR_OPTIONS[0].id);
  const [outfitId, setOutfitId] = useState(identity?.outfitId ?? OUTFIT_OPTIONS[0].id);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);
    setBusy(true);
    try {
      if (tab === 'guest') {
        await onGuestSubmit({ nickname: nickname.trim(), avatarId, outfitId });
        setSavedMsg('Passenger pass saved.');
        onContinueToRooms();
      } else if (tab === 'register') {
        await onRegister({
          username: username.trim(),
          password,
          nickname: nickname.trim(),
          avatarId,
          outfitId,
        });
        setSavedMsg('Account created and progress linked.');
        onContinueToRooms();
      } else {
        await onLogin({ username: username.trim(), password });
        onContinueToRooms();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080B12] text-[#F3F4F6] px-5 sm:px-8 py-8">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between gap-4 mb-8">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm text-[#9AA5B4] hover:text-[#F3F4F6]"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          {identity && (
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-2 text-xs text-[#9AA5B4] hover:text-[#E04B4B]"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 bg-[#101722] border border-white/10 rounded-lg p-6 sm:p-8">
            <p className="text-xs font-mono-tabular text-[#F5B84B] mb-1">Passenger identity</p>
            <h1 className="font-display text-3xl font-semibold tracking-wide text-[#F3F4F6]">
              Choose who boards tonight
            </h1>
            <p className="mt-2 text-sm text-[#9AA5B4]">
              Jump straight in as a guest, or optionally register a username to keep your stats and unlocks across browsers.
            </p>

            {/* Mode tabs */}
            <div className="mt-6 flex items-center gap-1 p-1 bg-[#080B12] rounded-md w-fit border border-white/10">
              {([
                { id: 'guest', label: 'Guest pass' },
                { id: 'register', label: 'Save account' },
                { id: 'login', label: 'Sign in' },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setError(null);
                  }}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    tab === t.id ? 'bg-[#1A2639] text-[#F3F4F6]' : 'text-[#9AA5B4] hover:text-[#F3F4F6]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-6">
              {tab !== 'login' && (
                <>
                  <div>
                    <label htmlFor="ll-nickname" className="block text-xs font-medium text-[#CBD5E1] mb-2">
                      Nickname
                    </label>
                    <input
                      id="ll-nickname"
                      type="text"
                      required
                      minLength={2}
                      maxLength={22}
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder="e.g. PlatformNine"
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#080B12] border border-white/15 text-sm text-[#F3F4F6] placeholder:text-[#64748B] focus:outline-none focus:border-[#F5B84B]"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[#CBD5E1] mb-2">Avatar</span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {AVATAR_OPTIONS.map((av) => {
                        const locked =
                          identity && !identity.unlockedAvatars.includes(av.id) && identity.isGuest;
                        const active = avatarId === av.id;
                        return (
                          <button
                            key={av.id}
                            type="button"
                            disabled={Boolean(locked)}
                            onClick={() => setAvatarId(av.id)}
                            className={`flex items-center gap-2.5 p-2.5 rounded-md border text-left transition-colors ${
                              active
                                ? 'bg-[#1A2639] border-[#F5B84B]'
                                : locked
                                ? 'bg-[#080B12]/50 border-white/5 opacity-45 cursor-not-allowed'
                                : 'bg-[#080B12] border-white/10 hover:border-white/25'
                            }`}
                          >
                            <AvatarBadge avatarId={av.id} outfitId={outfitId} size="sm" />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[#F3F4F6] truncate">{av.label}</div>
                              {locked && <div className="text-[10px] text-[#9AA5B4]">Play 2 matches</div>}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[#CBD5E1] mb-2">Appearance</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {OUTFIT_OPTIONS.map((outfit) => {
                        const active = outfitId === outfit.id;
                        return (
                          <button
                            key={outfit.id}
                            type="button"
                            onClick={() => setOutfitId(outfit.id)}
                            className={`p-3 rounded-md border text-left transition-colors ${
                              active
                                ? 'bg-[#1A2639] border-[#F5B84B]'
                                : 'bg-[#080B12] border-white/10 hover:border-white/25'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#F3F4F6]">{outfit.label}</span>
                              <span
                                className="w-3 h-3 rounded-sm shrink-0"
                                style={{ backgroundColor: outfit.accent }}
                              />
                            </div>
                            <p className="mt-1 text-[11px] text-[#9AA5B4]">{outfit.description}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {tab !== 'guest' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ll-username" className="block text-xs font-medium text-[#CBD5E1] mb-2">
                      Username
                    </label>
                    <input
                      id="ll-username"
                      type="text"
                      required
                      minLength={3}
                      maxLength={20}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="midnight_rider"
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#080B12] border border-white/15 text-sm text-[#F3F4F6] placeholder:text-[#64748B] focus:outline-none focus:border-[#F5B84B]"
                    />
                  </div>
                  <div>
                    <label htmlFor="ll-password" className="block text-xs font-medium text-[#CBD5E1] mb-2">
                      Password
                    </label>
                    <input
                      id="ll-password"
                      type="password"
                      required
                      minLength={tab === 'register' ? 6 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#080B12] border border-white/15 text-sm text-[#F3F4F6] placeholder:text-[#64748B] focus:outline-none focus:border-[#F5B84B]"
                    />
                  </div>
                </div>
              )}

              {error && (
                <p className="text-xs text-[#E04B4B] bg-[#E04B4B]/10 border border-[#E04B4B]/30 rounded-md px-3 py-2">
                  {error}
                </p>
              )}
              {savedMsg && (
                <p className="text-xs text-[#5FBF89] bg-[#5FBF89]/10 border border-[#5FBF89]/30 rounded-md px-3 py-2">
                  {savedMsg}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-2.5 rounded-md bg-[#F5B84B] text-[#080B12] text-sm font-semibold hover:bg-[#f7c56b] transition-colors disabled:opacity-50"
                >
                  {busy
                    ? 'Saving...'
                    : tab === 'guest'
                    ? 'Continue as guest'
                    : tab === 'register'
                    ? 'Create account & play'
                    : 'Sign in'}
                </button>
                {identity && tab === 'guest' && (
                  <button
                    type="button"
                    onClick={onContinueToRooms}
                    className="px-5 py-2.5 rounded-md border border-white/15 text-sm text-[#F3F4F6] hover:bg-white/5"
                  >
                    Go to rooms
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Live Player Preview & Real Stats */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-[#101722] border border-white/10 rounded-lg p-6">
              <p className="text-xs font-mono-tabular text-[#9AA5B4] mb-4">Boarding pass preview</p>
              <div className="flex items-center gap-4">
                <AvatarBadge avatarId={avatarId} outfitId={outfitId} size="lg" />
                <div>
                  <div className="font-display text-2xl font-semibold text-[#F3F4F6]">
                    {nickname.trim() || identity?.nickname || 'Unnamed Passenger'}
                  </div>
                  <div className="text-xs text-[#9AA5B4] mt-0.5">
                    {AVATAR_OPTIONS.find((a) => a.id === avatarId)?.label}
                    <span aria-hidden="true"> · </span>
                    {OUTFIT_OPTIONS.find((o) => o.id === outfitId)?.label}
                  </div>
                </div>
              </div>

              {identity && (
                <div className="mt-6 pt-5 border-t border-white/10 grid grid-cols-3 gap-4 text-center">
                  <div>
                    <div className="font-mono-tabular text-xl font-semibold text-[#F3F4F6]">
                      {identity.stats.matchesPlayed}
                    </div>
                    <div className="text-[11px] text-[#9AA5B4]">Matches</div>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-xl font-semibold text-[#5FBF89]">
                      {identity.stats.wins}
                    </div>
                    <div className="text-[11px] text-[#9AA5B4]">Wins</div>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-xl font-semibold text-[#F5B84B]">
                      {identity.stats.totalScore}
                    </div>
                    <div className="text-[11px] text-[#9AA5B4]">Score</div>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-[#101722] border border-white/10 rounded-lg p-6">
              <div className="flex items-center gap-2 mb-3">
                <Award className="w-4 h-4 text-[#F5B84B]" />
                <h2 className="text-sm font-semibold text-[#F3F4F6]">Achievements</h2>
              </div>
              {identity && identity.stats.achievements.length > 0 ? (
                <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-[#CBD5E1]">
                  {identity.stats.achievements.map((ach) => (
                    <span key={ach} className="text-[#5FBF89]">
                      {ach}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#9AA5B4]">
                  Finish journeys, catch disruptors, and reach your true stop to unlock badges.
                </p>
              )}

              {history.length > 0 && (
                <div className="mt-6 pt-5 border-t border-white/10 space-y-2.5">
                  <h3 className="text-xs font-medium text-[#CBD5E1]">Recent journeys</h3>
                  {history.slice(0, 4).map((m) => {
                    const me = m.players.find((p) => p.playerId === identity?.id);
                    return (
                      <div key={m.matchId} className="flex items-center justify-between gap-2 text-xs">
                        <div className="truncate text-[#9AA5B4]">
                          <span className="text-[#F3F4F6]">{m.routeName}</span>
                          {me && ` · ${ROLE_META[me.role].name}`}
                        </div>
                        <span className={`font-mono-tabular shrink-0 ${me?.isWinner ? 'text-[#5FBF89]' : 'text-[#9AA5B4]'}`}>
                          {me?.score ?? 0} pts
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
