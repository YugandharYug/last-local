import { useState } from 'react';
import { Check, Copy, LogOut, Play, Shield, Trash2, UserX } from 'lucide-react';
import type { PublicRoomState, RoomSettings } from '../../shared/gameTypes';
import { MODE_META, OUTFIT_OPTIONS } from '../../shared/gameTypes';
import { RAILWAY_ASSETS } from '../constants/assets';
import { AvatarBadge } from './AvatarBadge';

interface LobbyViewProps {
  room: PublicRoomState;
  playerId: string;
  wsConnected: boolean;
  onToggleReady: (ready: boolean) => void;
  onStartMatch: () => void;
  onKickPlayer: (targetId: string) => void;
  onCloseRoom: () => void;
  onLeaveRoom: () => void;
  onUpdateSettings: (settings: Partial<RoomSettings>, isPrivate?: boolean) => void;
  onSendChat: (text: string) => void;
}

export function LobbyView({
  room,
  playerId,
  wsConnected,
  onToggleReady,
  onStartMatch,
  onKickPlayer,
  onCloseRoom,
  onLeaveRoom,
  onUpdateSettings,
  onSendChat,
}: LobbyViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [chatText, setChatText] = useState('');

  const isHost = room.hostId === playerId;
  const me = room.players.find((p) => p.id === playerId);
  const inviteUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?room=${room.code}` : room.code;

  const copyText = (text: string, type: 'code' | 'link') => {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    if (type === 'code') {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } else {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText.trim());
    setChatText('');
  };

  return (
    <div className="min-h-screen bg-[#080B12] text-[#F3F4F6]">
      {/* Atmospheric header strip */}
      <div className="relative h-40 overflow-hidden border-b border-white/10">
        <img
          src={RAILWAY_ASSETS.rainyPlatform}
          alt="Rainy railway station platform at night waiting for departure"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080B12] via-[#080B12]/70 to-transparent" />
        <div className="absolute inset-0 max-w-6xl mx-auto px-5 sm:px-8 flex flex-col justify-end pb-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-mono-tabular text-[#F5B84B]">
                Platform lobby · {room.isPrivate ? 'Private' : 'Public'} · {MODE_META[room.settings.mode].name}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-wide text-[#F3F4F6]">
                {room.name}
              </h1>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
                <span
                  className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-[#5FBF89]' : 'bg-[#E04B4B]'}`}
                />
                {wsConnected ? 'Connected' : 'Reconnecting'}
              </span>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/15 bg-[#080B12]/70 text-[#CBD5E1] hover:text-[#F3F4F6]"
              >
                <LogOut className="w-3.5 h-3.5" />
                Leave
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Connected Passengers */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-[#101722] border border-white/10 rounded-lg p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-base font-semibold text-[#F3F4F6]">
                  Passengers on platform
                </h2>
                <p className="text-xs text-[#9AA5B4] font-mono-tabular mt-0.5">
                  {room.players.length} joined · min {room.settings.minPlayers} · max {room.settings.maxPlayers}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(room.code, 'code')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#080B12] border border-white/15 font-mono-tabular text-xs text-[#F5B84B] hover:border-[#F5B84B]"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {room.code}
                </button>
                <button
                  type="button"
                  onClick={() => copyText(inviteUrl, 'link')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#080B12] border border-white/15 text-xs text-[#CBD5E1] hover:border-white/30"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-[#5FBF89]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? 'Copied link' : 'Copy invite link'}
                </button>
              </div>
            </div>

            <div className="divide-y divide-white/10">
              {room.players.map((p) => {
                const outfitLabel = OUTFIT_OPTIONS.find((o) => o.id === p.outfitId)?.label ?? 'Traveler';
                return (
                  <div key={p.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarBadge avatarId={p.avatarId} outfitId={p.outfitId} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#F3F4F6] truncate">{p.nickname}</span>
                          {p.isHost && (
                            <span className="text-[11px] font-mono-tabular text-[#F5B84B]">Host</span>
                          )}
                          {p.id === playerId && (
                            <span className="text-[11px] text-[#9AA5B4]">(You)</span>
                          )}
                        </div>
                        <div className="text-xs text-[#9AA5B4]">
                          {outfitLabel}
                          <span aria-hidden="true"> · </span>
                          <span
                            className={
                              p.connectionStatus === 'connected'
                                ? 'text-[#5FBF89]'
                                : p.connectionStatus === 'reconnecting'
                                ? 'text-[#F5B84B]'
                                : 'text-[#E04B4B]'
                            }
                          >
                            {p.connectionStatus === 'connected'
                              ? 'Online'
                              : p.connectionStatus === 'reconnecting'
                              ? 'Reconnecting'
                              : 'Offline'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-xs font-medium ${
                          p.isReady ? 'text-[#5FBF89]' : 'text-[#9AA5B4]'
                        }`}
                      >
                        {p.isReady ? 'Ready' : 'Not ready'}
                      </span>
                      {isHost && p.id !== playerId && (
                        <button
                          type="button"
                          onClick={() => onKickPlayer(p.id)}
                          title={`Remove ${p.nickname}`}
                          className="p-1.5 rounded hover:bg-[#E04B4B]/15 text-[#9AA5B4] hover:text-[#E04B4B]"
                        >
                          <UserX className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Action Bar */}
            <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
              {me && !isHost && (
                <button
                  type="button"
                  onClick={() => onToggleReady(!me.isReady)}
                  className={`px-5 py-2.5 rounded-md text-sm font-semibold transition-colors ${
                    me.isReady
                      ? 'bg-[#1A2639] text-[#5FBF89] border border-[#5FBF89]/40'
                      : 'bg-[#F5B84B] text-[#080B12] hover:bg-[#f7c56b]'
                  }`}
                >
                  {me.isReady ? 'Ready to board' : 'Mark ready'}
                </button>
              )}

              {isHost && (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={!room.canStart}
                    onClick={onStartMatch}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-md bg-[#F5B84B] text-[#080B12] text-sm font-semibold hover:bg-[#f7c56b] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <Play className="w-4 h-4" />
                    Depart train
                  </button>
                  <button
                    type="button"
                    onClick={onCloseRoom}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md border border-[#E04B4B]/40 text-xs font-medium text-[#E04B4B] hover:bg-[#E04B4B]/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Close room
                  </button>
                </div>
              )}

              {room.startBlockedReason && (
                <p className="text-xs text-[#F5B84B]">{room.startBlockedReason}</p>
              )}
            </div>
          </div>

          {/* Dynamic Balancing Info */}
          <div className="bg-[#101722] border border-white/10 rounded-lg p-5 flex items-start gap-3">
            <Shield className="w-4 h-4 text-[#F5B84B] mt-0.5 shrink-0" />
            <div className="text-xs text-[#CBD5E1] leading-relaxed">
              Roles balance automatically when the host presses Depart train. Whether 2 friends or 16 strangers board,
              disruptors, investigators, witnesses, and ordinary passengers scale proportionally with coherent win rules.
            </div>
          </div>
        </div>

        {/* Right: Settings & Platform Chat */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#101722] border border-white/10 rounded-lg p-5">
            <h2 className="text-sm font-semibold text-[#F3F4F6] mb-4">Journey settings</h2>
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#9AA5B4]">Mode</span>
                {isHost ? (
                  <select
                    value={room.settings.mode}
                    onChange={(e) => onUpdateSettings({ mode: e.target.value as RoomSettings['mode'] })}
                    className="bg-[#080B12] border border-white/15 rounded px-2 py-1 text-[#F3F4F6]"
                  >
                    {(['normal', 'chaos', 'no_trust', 'friends'] as const).map((m) => (
                      <option key={m} value={m}>
                        {MODE_META[m].name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-[#F3F4F6] font-medium">{MODE_META[room.settings.mode].name}</span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#9AA5B4]">Duration</span>
                <span className="font-mono-tabular text-[#F3F4F6]">{room.settings.matchDurationMinutes} min</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#9AA5B4]">Difficulty</span>
                <span className="capitalize text-[#F3F4F6]">{room.settings.difficulty}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#9AA5B4]">Ticket swapping</span>
                <span className={room.settings.ticketSwappingEnabled ? 'text-[#5FBF89]' : 'text-[#9AA5B4]'}>
                  {room.settings.ticketSwappingEnabled ? 'Enabled' : 'Off'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#9AA5B4]">Forged announcements</span>
                <span className={room.settings.announcementBluffingEnabled ? 'text-[#5FBF89]' : 'text-[#9AA5B4]'}>
                  {room.settings.announcementBluffingEnabled ? 'Enabled' : 'Off'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#9AA5B4]">Power outages</span>
                <span className={room.settings.powerOutagesEnabled ? 'text-[#5FBF89]' : 'text-[#9AA5B4]'}>
                  {room.settings.powerOutagesEnabled ? 'Enabled' : 'Off'}
                </span>
              </div>
              {isHost && (
                <div className="pt-3 border-t border-white/10 flex items-center justify-between">
                  <span className="text-[#9AA5B4]">Room visibility</span>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({}, !room.isPrivate)}
                    className="text-[#F5B84B] hover:underline"
                  >
                    Switch to {room.isPrivate ? 'Public' : 'Private'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="bg-[#101722] border border-white/10 rounded-lg p-5 flex flex-col h-[320px]">
            <h2 className="text-sm font-semibold text-[#F3F4F6] mb-3">Platform chat</h2>
            <div className="flex-1 overflow-y-auto rail-scroll space-y-2.5 pr-1 text-xs">
              {room.chatMessages.length === 0 ? (
                <p className="text-[#64748B]">Greet passengers while everyone boards.</p>
              ) : (
                room.chatMessages.map((m) => (
                  <div key={m.id} className={m.isSystem ? 'text-[#9AA5B4] italic' : 'text-[#E5E7EB]'}>
                    {!m.isSystem && (
                      <span className="font-semibold text-[#F5B84B] mr-1.5">{m.senderName}:</span>
                    )}
                    <span>{m.text}</span>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleChatSubmit} className="mt-3 flex gap-2">
              <input
                type="text"
                maxLength={220}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Say hello on the platform..."
                className="flex-1 px-3 py-2 rounded-md bg-[#080B12] border border-white/15 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#F5B84B]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#1B2A40] text-xs font-semibold text-[#F3F4F6] hover:bg-[#243652]"
              >
                Send
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
