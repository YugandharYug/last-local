/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CompartmentId,
  LeaderboardEntry,
  MatchHighlight,
  MatchResults,
  PlayerIdentity,
  PrivatePlayerState,
  PublicRoomState,
  PublicRoomSummary,
  RoomSettings,
  VoteChoice,
} from '../shared/gameTypes';
import { api, getAuthToken, getWebSocketUrl, setAuthToken } from './utils/api';
import { isSupabaseMode } from './lib/supabase';
import { supabaseBackend } from './services/supabaseBackend';
import { soundEngine } from './utils/soundEngine';
import { LandingPage } from './components/LandingPage';
import { IdentityView } from './components/IdentityView';
import { RoomBrowserView } from './components/RoomBrowserView';
import { LobbyView } from './components/LobbyView';
import { GameView } from './components/GameView';
import { ResultsView } from './components/ResultsView';
import { LeaderboardView } from './components/LeaderboardView';

type Screen = 'landing' | 'identity' | 'rooms' | 'lobby' | 'game' | 'results' | 'leaderboard' | 'rules';

export default function App() {
  const [screen, setScreen] = useState<Screen>('landing');
  const [roomsInitialTab, setRoomsInitialTab] = useState<'join' | 'create'>('join');
  const [identity, setIdentity] = useState<PlayerIdentity | null>(null);
  const [history, setHistory] = useState<MatchResults[]>([]);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [highlights, setHighlights] = useState<MatchHighlight[]>([]);

  const [room, setRoom] = useState<PublicRoomState | null>(null);
  const [privateState, setPrivateState] = useState<PrivatePlayerState | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(null);

  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.45);

  const wsRef = useRef<WebSocket | null>(null);
  const activeRoomCodeRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevAnnouncementIdRef = useRef<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3800);
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      if (isSupabaseMode) {
        const [lb, hl] = await Promise.all([supabaseBackend.getLeaderboard(), supabaseBackend.getHighlights()]);
        setLeaderboard(lb);
        setHighlights(hl);
      } else {
        const [lb, hl] = await Promise.all([api.getLeaderboard(), api.getHighlights()]);
        setLeaderboard(lb.leaderboard);
        setHighlights(hl.highlights);
      }
    } catch {
      // Quiet fallback
    }
  }, []);

  const refreshRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      if (isSupabaseMode) {
        const rooms = await supabaseBackend.listRooms();
        setPublicRooms(rooms);
      } else {
        const res = await api.listRooms();
        setPublicRooms(res.rooms);
      }
    } catch {
      // Ignore transient error
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  // Load invite code from URL query param (?room=XXXXXX) without fake data
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code && /^[A-Za-z0-9]{4,8}$/.test(code)) {
      setPendingInviteCode(code.toUpperCase());
    }
  }, []);

  // Initial bootstrap: check saved session + real leaderboard/highlights
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = isSupabaseMode ? await supabaseBackend.getMe() : await api.getMe();
        if (!cancelled && me.identity) {
          setIdentity(me.identity);
          if (me.history) setHistory(me.history);
        }
      } catch {
        // Guest not yet created
      }
      await refreshStats();
      await refreshRooms();
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshRooms, refreshStats]);

  // Unlock Web Audio API after first interaction
  useEffect(() => {
    const unlock = () => soundEngine.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const applyRoomState = useCallback((nextRoom: PublicRoomState) => {
    activeRoomCodeRef.current = nextRoom.code;
    setRoom(nextRoom);

    if (nextRoom.status === 'waiting') {
      soundEngine.stopAmbience();
      prevPhaseRef.current = null;
      setScreen('lobby');
    } else if (nextRoom.status === 'in_progress' && nextRoom.match) {
      const nextPhase = nextRoom.match.phase;
      if (prevPhaseRef.current !== nextPhase) {
        if (nextPhase === 'journey') {
          soundEngine.playDepartureHorn();
          soundEngine.startAmbience();
        } else if (nextPhase === 'station_stop') {
          soundEngine.stopAmbience();
          if (nextRoom.match.powerOutageActive) soundEngine.playPowerOutage();
          else soundEngine.playStationBell();
        } else if (nextPhase === 'investigation') {
          soundEngine.stopAmbience();
          soundEngine.playInvestigationAlert();
        } else if (nextPhase === 'boarding') {
          soundEngine.playAnnouncementChime();
        }
        prevPhaseRef.current = nextPhase;
      }
      const topAnn = nextRoom.match.announcements[0];
      if (topAnn && topAnn.id !== prevAnnouncementIdRef.current) {
        if (prevAnnouncementIdRef.current !== null) {
          soundEngine.playAnnouncementChime();
        }
        prevAnnouncementIdRef.current = topAnn.id;
      }
      setScreen('game');
    } else if (nextRoom.status === 'finished' && nextRoom.match?.results) {
      soundEngine.stopAmbience();
      soundEngine.playStationBell();
      setScreen('results');
      void refreshStats();
      const refreshMe = isSupabaseMode ? supabaseBackend.getMe() : api.getMe();
      void refreshMe
        .then((res) => {
          if (res.identity) setIdentity(res.identity);
          if (res.history) setHistory(res.history);
        })
        .catch(() => undefined);
    }
  }, [refreshStats]);

  // Send action over Supabase Realtime or active WebSocket
  const sendWs = useCallback((payload: Record<string, unknown>, silent = false) => {
    if (isSupabaseMode) {
      supabaseBackend.sendAction(payload);
      return;
    }
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    } else if (!silent) {
      showToast('Reconnecting to train server...');
    }
  }, [showToast]);

  // Connect & maintain WebSocket whenever identity exists (Express/WS mode only)
  const connectWebSocket = useCallback(() => {
    if (isSupabaseMode || unmountedRef.current) return;
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const ws = new WebSocket(getWebSocketUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      const token = getAuthToken();
      if (token) {
        ws.send(JSON.stringify({ type: 'auth', token }));
      }
      if (activeRoomCodeRef.current) {
        ws.send(JSON.stringify({ type: 'room:join', roomCode: activeRoomCodeRef.current }));
      }
    };

    ws.onmessage = (evt) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'auth:ok') {
        if (activeRoomCodeRef.current) {
          ws.send(JSON.stringify({ type: 'room:join', roomCode: activeRoomCodeRef.current }));
        }
        return;
      }

      if (msg.type === 'error' && typeof msg.message === 'string') {
        showToast(msg.message);
        return;
      }

      if (msg.type === 'room:kicked' || msg.type === 'room:closed') {
        activeRoomCodeRef.current = null;
        setRoom(null);
        setPrivateState(null);
        soundEngine.stopAmbience();
        setScreen('rooms');
        void refreshRooms();
        showToast(typeof msg.message === 'string' ? msg.message : 'Room closed.');
        return;
      }

      if (msg.type === 'room:left') {
        activeRoomCodeRef.current = null;
        setRoom(null);
        setPrivateState(null);
        soundEngine.stopAmbience();
        setScreen('rooms');
        void refreshRooms();
        return;
      }

      if (msg.type === 'room:state' && msg.room) {
        applyRoomState(msg.room as PublicRoomState);
        return;
      }

      if (msg.type === 'private:state' && msg.privateState) {
        setPrivateState(msg.privateState as PrivatePlayerState);
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
      wsRef.current = null;
      if (!unmountedRef.current) {
        reconnectTimerRef.current = window.setTimeout(() => connectWebSocket(), 1800);
      }
    };
  }, [applyRoomState, refreshRooms, showToast]);

  const joinRoomSupabase = useCallback(
    (code: string, userIdentity: PlayerIdentity) => {
      void supabaseBackend.joinRoom(code, userIdentity, {
        onRoomState: applyRoomState,
        onPrivateState: (priv) => setPrivateState(priv),
        onConnectionChange: (connected) => setWsConnected(connected),
        onError: (message) => showToast(message),
        onRoomClosedOrKicked: (message) => {
          activeRoomCodeRef.current = null;
          setRoom(null);
          setPrivateState(null);
          soundEngine.stopAmbience();
          setScreen('rooms');
          void refreshRooms();
          showToast(message);
        },
        onRoomLeft: () => {
          activeRoomCodeRef.current = null;
          setRoom(null);
          setPrivateState(null);
          soundEngine.stopAmbience();
          setScreen('rooms');
          void refreshRooms();
        },
      });
    },
    [applyRoomState, refreshRooms, showToast]
  );

  useEffect(() => {
    unmountedRef.current = false;
    if (identity) {
      if (isSupabaseMode) {
        setWsConnected(true);
      } else {
        connectWebSocket();
      }
    }
    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (isSupabaseMode) supabaseBackend.leaveChannel();
      soundEngine.stopAmbience();
    };
  }, [identity, connectWebSocket]);

  // If user arrives via ?room=CODE and signs in, auto-join room
  useEffect(() => {
    if (identity && pendingInviteCode && !room && (isSupabaseMode || wsConnected)) {
      activeRoomCodeRef.current = pendingInviteCode;
      if (isSupabaseMode) {
        joinRoomSupabase(pendingInviteCode, identity);
      } else {
        sendWs({ type: 'room:join', roomCode: pendingInviteCode });
      }
      setPendingInviteCode(null);
    }
  }, [identity, wsConnected, pendingInviteCode, room, sendWs, joinRoomSupabase]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleVolumeChange = (v: number) => {
    setVolume(v);
    soundEngine.setVolume(v);
  };

  const handlePlayNow = () => {
    soundEngine.unlock();
    if (identity) {
      setRoomsInitialTab('join');
      setScreen('rooms');
      void refreshRooms();
    } else {
      setScreen('identity');
    }
  };

  const handleCreateRoomNav = () => {
    soundEngine.unlock();
    if (identity) {
      setRoomsInitialTab('create');
      setScreen('rooms');
    } else {
      setRoomsInitialTab('create');
      setScreen('identity');
    }
  };

  const handleGuestSubmit = async (payload: { nickname: string; avatarId: string; outfitId: string }) => {
    if (isSupabaseMode) {
      const next = await supabaseBackend.createOrUpdateGuest(payload);
      setIdentity(next);
      return;
    }
    const res = await api.createOrUpdateGuest(payload);
    if (res.token) setAuthToken(res.token);
    setIdentity(res.identity);
  };

  const handleRegister = async (payload: { username: string; password: string; nickname: string; avatarId: string; outfitId: string }) => {
    if (isSupabaseMode) {
      const next = await supabaseBackend.register(payload);
      setIdentity(next);
      return;
    }
    const res = await api.register(payload);
    if (res.token) setAuthToken(res.token);
    setIdentity(res.identity);
  };

  const handleLogin = async (payload: { username: string; password: string }) => {
    if (isSupabaseMode) {
      const next = await supabaseBackend.login(payload);
      setIdentity(next);
      return;
    }
    const res = await api.login(payload);
    if (res.token) setAuthToken(res.token);
    setIdentity(res.identity);
  };

  const handleLogout = async () => {
    if (isSupabaseMode) {
      await supabaseBackend.logout();
    } else {
      await api.logout();
      setAuthToken(null);
      if (wsRef.current) wsRef.current.close();
    }
    setIdentity(null);
    setRoom(null);
    setPrivateState(null);
    activeRoomCodeRef.current = null;
    setScreen('landing');
  };

  const handleCreateRoom = async (payload: { name: string; isPrivate: boolean; settings: Partial<RoomSettings> }) => {
    if (isSupabaseMode && identity) {
      const created = await supabaseBackend.createRoom(identity, payload);
      activeRoomCodeRef.current = created.code;
      setRoom(created);
      setScreen('lobby');
      joinRoomSupabase(created.code, identity);
      return;
    }
    const res = await api.createRoom(payload);
    activeRoomCodeRef.current = res.room.code;
    setRoom(res.room);
    setScreen('lobby');
    sendWs({ type: 'room:join', roomCode: res.room.code }, true);
  };

  const handleJoinByCode = (code: string) => {
    soundEngine.unlock();
    activeRoomCodeRef.current = code;
    if (isSupabaseMode && identity) {
      joinRoomSupabase(code, identity);
    } else {
      sendWs({ type: 'room:join', roomCode: code });
    }
  };

  return (
    <>
      {toast && (
        <div
          role="alert"
          className="fixed top-4 right-4 z-[60] max-w-sm bg-[#121C2B] border border-[#F5B84B]/50 text-[#F3F4F6] text-xs px-4 py-3 rounded-md shadow-xl"
        >
          {toast}
        </div>
      )}

      {screen === 'landing' && (
        <LandingPage
          identity={identity}
          leaderboard={leaderboard}
          highlights={highlights}
          onPlayNow={handlePlayNow}
          onCreateRoom={handleCreateRoomNav}
          onOpenLeaderboard={() => {
            void refreshStats();
            setScreen('leaderboard');
          }}
          onOpenRules={() => setScreen('rules')}
        />
      )}

      {screen === 'identity' && (
        <IdentityView
          identity={identity}
          history={history}
          onGuestSubmit={handleGuestSubmit}
          onRegister={handleRegister}
          onLogin={handleLogin}
          onLogout={handleLogout}
          onBack={() => setScreen('landing')}
          onContinueToRooms={() => {
            void refreshRooms();
            setScreen('rooms');
          }}
        />
      )}

      {screen === 'rooms' && identity && (
        <RoomBrowserView
          identity={identity}
          rooms={publicRooms}
          initialTab={roomsInitialTab}
          loadingRooms={loadingRooms}
          onRefreshRooms={() => void refreshRooms()}
          onCreateRoom={handleCreateRoom}
          onJoinByCode={handleJoinByCode}
          onEditIdentity={() => setScreen('identity')}
          onBack={() => setScreen('landing')}
        />
      )}

      {screen === 'lobby' && room && identity && (
        <LobbyView
          room={room}
          playerId={identity.id}
          wsConnected={wsConnected}
          onToggleReady={(ready) => sendWs({ type: 'lobby:ready', ready })}
          onStartMatch={() => {
            soundEngine.unlock();
            sendWs({ type: 'match:start' });
          }}
          onKickPlayer={(targetId) => sendWs({ type: 'lobby:kick', targetId })}
          onCloseRoom={() => sendWs({ type: 'lobby:close' })}
          onLeaveRoom={() => sendWs({ type: 'room:leave' })}
          onUpdateSettings={(settings, isPrivate) =>
            sendWs({ type: 'lobby:update_settings', settings, isPrivate })
          }
          onSendChat={(text) => sendWs({ type: 'chat:send', scope: 'train', text })}
        />
      )}

      {screen === 'game' && room && room.match && privateState && identity && (
        <GameView
          room={room}
          privateState={privateState}
          playerId={identity.id}
          wsConnected={wsConnected}
          muted={muted}
          onToggleMute={handleToggleMute}
          onMoveCompartment={(compartment: CompartmentId) => {
            soundEngine.playTicketPunch();
            sendWs({ type: 'action:move', compartment });
          }}
          onUseAbility={(payload) => {
            soundEngine.playTicketPunch();
            sendWs({ type: 'action:ability', ...payload });
          }}
          onWarnPlayer={(targetId) => sendWs({ type: 'action:warn', targetId })}
          onAccuse={(targetId, reason) => sendWs({ type: 'investigation:accuse', targetId, reason })}
          onDefend={(text) => sendWs({ type: 'investigation:defend', text })}
          onVoteInvestigation={(choice: VoteChoice) => sendWs({ type: 'investigation:vote', choice })}
          onClaimLuggage={() => sendWs({ type: 'action:claim_luggage' })}
          onEmergencyVote={(choice) => sendWs({ type: 'action:emergency_vote', choice })}
          onShareClue={(clueId) => sendWs({ type: 'action:share_clue', clueId })}
          onOfferTrade={(targetId, clueId) => sendWs({ type: 'action:offer_trade', targetId, clueId })}
          onRespondTrade={(tradeId, accept) => sendWs({ type: 'action:respond_trade', tradeId, accept })}
          onAddNote={(text) => sendWs({ type: 'action:note', text })}
          onSendChat={(text, scope, isReaction) =>
            sendWs({ type: 'chat:send', text, scope, isReaction })
          }
          onAdvancePhase={() => sendWs({ type: 'host:advance_phase' })}
          onLeaveRoom={() => sendWs({ type: 'room:leave' })}
        />
      )}

      {screen === 'results' && room?.match?.results && identity && (
        <ResultsView
          results={room.match.results}
          playerId={identity.id}
          isHost={room.hostId === identity.id}
          onReturnToLobby={() => sendWs({ type: 'lobby:return' })}
          onLeaveRoom={() => sendWs({ type: 'room:leave' })}
        />
      )}

      {(screen === 'leaderboard' || screen === 'rules') && (
        <LeaderboardView
          section={screen}
          leaderboard={leaderboard}
          highlights={highlights}
          muted={muted}
          volume={volume}
          onToggleMute={handleToggleMute}
          onVolumeChange={handleVolumeChange}
          onSwitchSection={(s) => setScreen(s)}
          onBack={() => setScreen('landing')}
        />
      )}
    </>
  );
}
