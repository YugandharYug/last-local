import { useState } from 'react';
import { ArrowLeft, Plus, RefreshCw, Search } from 'lucide-react';
import type {
  Difficulty,
  GameMode,
  PlayerIdentity,
  PublicRoomSummary,
  RoomSettings,
} from '../../shared/gameTypes';
import { DEFAULT_ROOM_SETTINGS, MODE_META } from '../../shared/gameTypes';
import { AvatarBadge } from './AvatarBadge';

interface RoomBrowserViewProps {
  identity: PlayerIdentity;
  rooms: PublicRoomSummary[];
  initialTab: 'join' | 'create';
  loadingRooms: boolean;
  onRefreshRooms: () => void;
  onCreateRoom: (payload: { name: string; isPrivate: boolean; settings: Partial<RoomSettings> }) => Promise<void>;
  onJoinByCode: (code: string) => void;
  onEditIdentity: () => void;
  onBack: () => void;
}

export function RoomBrowserView({
  identity,
  rooms,
  initialTab,
  loadingRooms,
  onRefreshRooms,
  onCreateRoom,
  onJoinByCode,
  onEditIdentity,
  onBack,
}: RoomBrowserViewProps) {
  const [tab, setTab] = useState<'join' | 'create'>(initialTab);
  const [joinCode, setJoinCode] = useState('');
  const [roomName, setRoomName] = useState(`${identity.nickname}'s Train`);
  const [isPrivate, setIsPrivate] = useState(false);
  const [settings, setSettings] = useState<RoomSettings>({ ...DEFAULT_ROOM_SETTINGS });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onCreateRoom({ name: roomName.trim(), isPrivate, settings });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length < 4) {
      setError('Enter the 6-character room code shared by your host.');
      return;
    }
    onJoinByCode(cleaned);
  };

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
            Home
          </button>

          <button
            type="button"
            onClick={onEditIdentity}
            className="inline-flex items-center gap-3 px-3 py-1.5 rounded-md bg-[#101722] border border-white/10 hover:border-white/25 transition-colors"
          >
            <AvatarBadge avatarId={identity.avatarId} outfitId={identity.outfitId} size="sm" />
            <div className="text-left">
              <div className="text-xs font-semibold text-[#F3F4F6]">{identity.nickname}</div>
              <div className="text-[11px] text-[#9AA5B4]">Edit pass</div>
            </div>
          </button>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
          <div>
            <p className="text-xs font-mono-tabular text-[#F5B84B] mb-1">Station concourse</p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-wide text-[#F3F4F6]">
              Board or host a train
            </h1>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#101722] border border-white/10 rounded-md">
            <button
              type="button"
              onClick={() => {
                setTab('join');
                setError(null);
              }}
              className={`px-4 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                tab === 'join' ? 'bg-[#1F2D42] text-[#F3F4F6]' : 'text-[#9AA5B4] hover:text-[#F3F4F6]'
              }`}
            >
              Join room
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('create');
                setError(null);
              }}
              className={`px-4 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                tab === 'create' ? 'bg-[#1F2D42] text-[#F3F4F6]' : 'text-[#9AA5B4] hover:text-[#F3F4F6]'
              }`}
            >
              Create room
            </button>
          </div>
        </div>

        {tab === 'join' ? (
          <div className="space-y-8">
            <form
              onSubmit={handleJoinSubmit}
              className="bg-[#101722] border border-white/10 rounded-lg p-6 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
            >
              <div className="flex-1">
                <label htmlFor="ll-room-code" className="block text-xs font-medium text-[#CBD5E1] mb-2">
                  Have a room code?
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="ll-room-code"
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Enter 6-letter code (e.g. K7M2P9)"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-md bg-[#080B12] border border-white/15 font-mono-tabular text-sm tracking-widest text-[#F3F4F6] placeholder:tracking-normal placeholder:font-sans placeholder:text-[#64748B] focus:outline-none focus:border-[#F5B84B]"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="px-6 py-2.5 rounded-md bg-[#F5B84B] text-[#080B12] text-sm font-semibold hover:bg-[#f7c56b] transition-colors whitespace-nowrap shrink-0"
              >
                Join by code
              </button>
            </form>

            {error && (
              <p className="text-xs text-[#E04B4B] bg-[#E04B4B]/10 border border-[#E04B4B]/30 rounded-md px-3 py-2">
                {error}
              </p>
            )}

            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-[#F3F4F6]">Public rooms</h2>
                <button
                  type="button"
                  onClick={onRefreshRooms}
                  className="inline-flex items-center gap-1.5 text-xs text-[#9AA5B4] hover:text-[#F3F4F6]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {rooms.length === 0 ? (
                <div className="rounded-lg bg-[#101722] border border-white/10 p-10 text-center">
                  <p className="text-sm font-medium text-[#F3F4F6]">No public trains are waiting right now.</p>
                  <p className="mt-1.5 text-xs text-[#9AA5B4]">
                    Create a room and share the code or invite link with friends to depart.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('create')}
                    className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#F5B84B] text-[#080B12] text-xs font-semibold hover:bg-[#f7c56b]"
                  >
                    <Plus className="w-4 h-4" />
                    Create first room
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {rooms.map((r) => {
                    const joinable = r.status === 'waiting' && r.playerCount < r.maxPlayers;
                    return (
                      <div
                        key={r.code}
                        className="bg-[#101722] border border-white/10 rounded-lg p-5 flex flex-col justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-display text-xl font-semibold text-[#F3F4F6] truncate">{r.name}</h3>
                            <span className="font-mono-tabular text-xs text-[#F5B84B] shrink-0">{r.code}</span>
                          </div>
                          <p className="mt-1 text-xs text-[#9AA5B4]">
                            Host: {r.hostName}
                            <span aria-hidden="true"> · </span>
                            {MODE_META[r.mode].name}
                          </p>
                          <p className="mt-2 text-xs text-[#CBD5E1] font-mono-tabular">
                            {r.playerCount} / {r.maxPlayers} passengers
                            <span aria-hidden="true"> · </span>
                            <span className={r.status === 'waiting' ? 'text-[#5FBF89]' : 'text-[#F5B84B]'}>
                              {r.status === 'waiting' ? 'Waiting on platform' : r.status === 'in_progress' ? 'In transit' : 'Finished'}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!joinable}
                          onClick={() => onJoinByCode(r.code)}
                          className="w-full py-2 rounded-md text-xs font-semibold bg-[#1B2A40] text-[#F3F4F6] hover:bg-[#243652] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          {joinable ? 'Step aboard' : r.status === 'in_progress' ? 'Already departed' : 'Room full'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleCreate(e)} className="bg-[#101722] border border-white/10 rounded-lg p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <label htmlFor="ll-room-name" className="block text-xs font-medium text-[#CBD5E1] mb-2">
                  Room name
                </label>
                <input
                  id="ll-room-name"
                  type="text"
                  required
                  maxLength={36}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-md bg-[#080B12] border border-white/15 text-sm text-[#F3F4F6] focus:outline-none focus:border-[#F5B84B]"
                />
              </div>
              <div>
                <span className="block text-xs font-medium text-[#CBD5E1] mb-2">Visibility</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPrivate(false)}
                    className={`py-2.5 rounded-md border text-xs font-semibold transition-colors ${
                      !isPrivate ? 'bg-[#1A2639] border-[#F5B84B] text-[#F3F4F6]' : 'bg-[#080B12] border-white/10 text-[#9AA5B4]'
                    }`}
                  >
                    Public room
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPrivate(true)}
                    className={`py-2.5 rounded-md border text-xs font-semibold transition-colors ${
                      isPrivate ? 'bg-[#1A2639] border-[#F5B84B] text-[#F3F4F6]' : 'bg-[#080B12] border-white/10 text-[#9AA5B4]'
                    }`}
                  >
                    Private invite
                  </button>
                </div>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#CBD5E1] mb-2">Game mode</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(['normal', 'chaos', 'no_trust', 'friends'] as GameMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, mode: m }))}
                    className={`p-3.5 rounded-md border text-left transition-colors ${
                      settings.mode === m
                        ? 'bg-[#1A2639] border-[#F5B84B]'
                        : 'bg-[#080B12] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#F3F4F6]">{MODE_META[m].name}</div>
                    <div className="mt-1 text-[11px] text-[#9AA5B4]">{MODE_META[m].tagline}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <label htmlFor="ll-duration" className="block text-xs font-medium text-[#CBD5E1] mb-2">
                  Match duration ({settings.matchDurationMinutes} min)
                </label>
                <input
                  id="ll-duration"
                  type="range"
                  min={5}
                  max={18}
                  value={settings.matchDurationMinutes}
                  onChange={(e) => setSettings((s) => ({ ...s, matchDurationMinutes: Number(e.target.value) }))}
                  className="w-full accent-[#F5B84B]"
                />
              </div>
              <div>
                <label htmlFor="ll-min" className="block text-xs font-medium text-[#CBD5E1] mb-2">
                  Min passengers to start
                </label>
                <input
                  id="ll-min"
                  type="number"
                  min={2}
                  max={24}
                  value={settings.minPlayers}
                  onChange={(e) => {
                    const minVal = Math.max(2, Math.min(24, Number(e.target.value) || 2));
                    setSettings((s) => ({ ...s, minPlayers: minVal, maxPlayers: Math.max(minVal, s.maxPlayers) }));
                  }}
                  className="w-full px-3 py-2 rounded-md bg-[#080B12] border border-white/15 font-mono-tabular text-sm text-[#F3F4F6]"
                />
              </div>
              <div>
                <label htmlFor="ll-max" className="block text-xs font-medium text-[#CBD5E1] mb-2">
                  Max room capacity
                </label>
                <input
                  id="ll-max"
                  type="number"
                  min={settings.minPlayers}
                  max={24}
                  value={settings.maxPlayers}
                  onChange={(e) => {
                    const maxVal = Math.max(settings.minPlayers, Math.min(24, Number(e.target.value) || 12));
                    setSettings((s) => ({ ...s, maxPlayers: maxVal }));
                  }}
                  className="w-full px-3 py-2 rounded-md bg-[#080B12] border border-white/15 font-mono-tabular text-sm text-[#F3F4F6]"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#CBD5E1] mb-2">Difficulty</span>
              <div className="flex flex-wrap gap-2">
                {(['relaxed', 'standard', 'intense'] as Difficulty[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, difficulty: d }))}
                    className={`px-4 py-1.5 rounded-md border text-xs capitalize ${
                      settings.difficulty === d
                        ? 'bg-[#1A2639] border-[#F5B84B] text-[#F3F4F6]'
                        : 'bg-[#080B12] border-white/10 text-[#9AA5B4]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {([
                { key: 'ticketSwappingEnabled', label: 'Allow ticket swapping' },
                { key: 'announcementBluffingEnabled', label: 'Allow forged announcements' },
                { key: 'powerOutagesEnabled', label: 'Enable power failure events' },
                { key: 'falseAccusationPenalty', label: 'Penalize false accusations' },
              ] as const).map((rule) => (
                <label
                  key={rule.key}
                  className="flex items-center justify-between gap-3 p-3 rounded-md bg-[#080B12] border border-white/10 cursor-pointer"
                >
                  <span className="text-xs text-[#E5E7EB]">{rule.label}</span>
                  <input
                    type="checkbox"
                    checked={settings[rule.key]}
                    onChange={(e) => setSettings((s) => ({ ...s, [rule.key]: e.target.checked }))}
                    className="accent-[#F5B84B] w-4 h-4"
                  />
                </label>
              ))}
            </div>

            {error && (
              <p className="text-xs text-[#E04B4B] bg-[#E04B4B]/10 border border-[#E04B4B]/30 rounded-md px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="px-6 py-3 rounded-md bg-[#F5B84B] text-[#080B12] text-sm font-semibold hover:bg-[#f7c56b] disabled:opacity-50 transition-colors"
            >
              {busy ? 'Creating room...' : 'Open room lobby'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
