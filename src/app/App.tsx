import { useCallback, useEffect, useRef, useState } from 'react';
import { createEmptyDraftSlots } from '@shared/game/actions';
import { ROOM_CODE_LENGTH, type AvatarId, type PingType, type RoleId } from '@shared/game/constants';
import type { ClientSnapshot, PlannedAction } from '@shared/game/types';
import { formatClientError, generateRequestId, sendGameCommand } from '@/lib/api';
import { soundEngine } from '@/lib/audio';
import {
  loadPreferences,
  loadSession,
  savePreferences,
  saveSession,
  type StoredSession,
  type UserPreferences,
} from '@/lib/storage';
import { RulesModal } from '@/components/RulesModal';
import { SettingsModal } from '@/components/SettingsModal';
import { HomeView } from '@/features/home/HomeView';
import { LobbyView } from '@/features/lobby/LobbyView';
import { MatchView } from '@/features/match/MatchView';
import { ResultsView } from '@/features/debrief/ResultsView';
import { TutorialView } from '@/features/tutorial/TutorialView';
import type { SelectedTarget } from '@/features/map/SchematicMap';

type RouteState =
  | { view: 'home'; joinCode?: string }
  | { view: 'tutorial' }
  | { view: 'room'; roomCode: string };

function parseLocation(): RouteState {
  const path = window.location.pathname;
  const match = path.match(/^\/room\/([A-Za-z0-9]+)\/?$/);
  if (match && match[1]) {
    return { view: 'room', roomCode: match[1].toUpperCase().slice(0, ROOM_CODE_LENGTH) };
  }
  if (path.startsWith('/tutorial')) {
    return { view: 'tutorial' };
  }
  const params = new URLSearchParams(window.location.search);
  const queryCode = params.get('room');
  if (queryCode) {
    return { view: 'home', joinCode: queryCode.toUpperCase().slice(0, ROOM_CODE_LENGTH) };
  }
  return { view: 'home' };
}

function pushPath(path: string): void {
  if (window.location.pathname !== path) {
    window.history.pushState(null, '', path);
  }
}

export function App() {
  const [route, setRoute] = useState<RouteState>(() => parseLocation());
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadPreferences());
  const [session, setSession] = useState<StoredSession | null>(() => loadSession());
  const [snapshot, setSnapshot] = useState<ClientSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [homeError, setHomeError] = useState<{ message: string; nextAction?: string } | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<Array<{ id: string; text: string }>>([]);
  const [announcement, setAnnouncement] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<'ok' | 'intermittent' | 'offline'>('ok');

  // Authoritative server clock offset (serverNow - localNow)
  const serverOffsetRef = useRef(0);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Local draft state separated cleanly from authoritative snapshot
  const [localDraftSlots, setLocalDraftSlots] = useState<[PlannedAction, PlannedAction]>(() =>
    createEmptyDraftSlots(),
  );
  const [draftDirty, setDraftDirty] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const draftSeqRef = useRef(0);
  const lastSyncedRoundRef = useRef<string>('');
  const lastPhaseRef = useRef<string>('');
  const announcedThresholdsRef = useRef<Set<string>>(new Set());

  const pollingBusyRef = useRef(false);
  const errorStreakRef = useRef(0);

  const notify = useCallback((text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const updatePrefs = useCallback((patch: Partial<UserPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next);
      return next;
    });
  }, []);

  // Apply accessibility attributes and audio settings
  useEffect(() => {
    document.documentElement.dataset.highContrast = String(prefs.highContrast);
    document.documentElement.dataset.reducedMotion = String(prefs.reducedMotion);
    soundEngine.configure({
      enabled: prefs.soundEnabled,
      masterVolume: prefs.masterVolume,
      ambienceVolume: prefs.ambienceVolume,
      effectsVolume: prefs.effectsVolume,
    });
  }, [prefs]);

  // Browser history navigation (back button never mutates server state or leaves room silently)
  useEffect(() => {
    const onPop = () => setRoute(parseLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Tick local countdown clock every 500ms
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  const applySnapshot = useCallback((next: ClientSnapshot, serverNow: number) => {
    serverOffsetRef.current = serverNow - Date.now();
    setConnectionStatus('ok');
    errorStreakRef.current = 0;

    setSnapshot((prev) => {
      if (prev && prev.matchId === next.matchId && next.revision < prev.revision) {
        return prev; // Discard out-of-order stale snapshot
      }
      return next;
    });

    // Sync local draft cleanly when entering a new round/match or when not actively editing
    const roundKey = `${next.matchId}:r${next.roundIndex}`;
    const roundChanged = lastSyncedRoundRef.current !== roundKey;
    if (roundChanged) {
      lastSyncedRoundRef.current = roundKey;
      setDraftDirty(false);
      setLocalDraftSlots(next.selfDraft?.slots ?? createEmptyDraftSlots());
    } else if (next.selfDraft?.locked && next.selfDraft.slots) {
      setDraftDirty(false);
      setLocalDraftSlots(next.selfDraft.slots);
    }

    // Polite live-region announcement on meaningful phase changes only
    const phaseKey = `${next.matchId}:${next.phase}:${next.roundIndex}`;
    if (lastPhaseRef.current !== phaseKey) {
      lastPhaseRef.current = phaseKey;
      if (next.phase === 'BRIEFING') {
        setAnnouncement(`Round ${next.roundIndex + 1} briefing started.`);
        soundEngine.playTone('phase');
      } else if (next.phase === 'PLANNING') {
        setAnnouncement(`Round ${next.roundIndex + 1} planning open. Assign your two slots and lock your plan.`);
        soundEngine.playTone('phase');
      } else if (next.phase === 'DEBRIEF') {
        setAnnouncement(`Round ${next.roundIndex + 1} resolved. Team score is now ${next.teamScore}.`);
        soundEngine.playTone('confirm');
      } else if (next.phase === 'FINISHED' && next.finalResults) {
        setAnnouncement(`Match complete. Final rating: ${next.finalResults.rating.label}, score ${next.finalResults.finalScore}.`);
        soundEngine.playTone('phase');
      }
    }
  }, []);

  const fetchState = useCallback(
    async (activeSession: StoredSession) => {
      if (pollingBusyRef.current) return;
      pollingBusyRef.current = true;
      try {
        const res = await sendGameCommand({
          command: 'getState',
          roomCode: activeSession.roomCode,
          token: activeSession.token,
        });
        if (res.snapshot) {
          applySnapshot(res.snapshot, res.serverNow);
        }
      } catch (err) {
        const info = formatClientError(err);
        errorStreakRef.current += 1;
        if (info.code === 'ROOM_NOT_FOUND' || info.code === 'ROOM_EXPIRED' || info.code === 'UNAUTHORIZED') {
          saveSession(null);
          setSession(null);
          setSnapshot(null);
          setHomeError({ message: info.message, nextAction: info.nextAction });
          setRoute({ view: 'home' });
          pushPath('/');
        } else {
          setConnectionStatus(errorStreakRef.current >= 3 ? 'offline' : 'intermittent');
        }
      } finally {
        pollingBusyRef.current = false;
      }
    },
    [applySnapshot],
  );

  // Adaptive polling with hidden-tab suspension & instant visibility recovery
  useEffect(() => {
    if (!session) return;

    void fetchState(session);

    let cancelled = false;
    let timerId: number | null = null;

    const scheduleNext = () => {
      if (cancelled) return;
      const isHidden = document.visibilityState === 'hidden';
      const activePhase =
        snapshot?.phase === 'PLANNING' ||
        snapshot?.phase === 'BRIEFING' ||
        snapshot?.phase === 'RESOLVING' ||
        snapshot?.phase === 'DEBRIEF';
      const baseMs = isHidden ? 8000 : activePhase ? 1600 : 3500;
      const backoff = errorStreakRef.current > 0 ? Math.min(8000, 1000 * 2 ** errorStreakRef.current) : 0;
      const jitter = Math.floor(Math.random() * 250);
      timerId = window.setTimeout(async () => {
        if (document.visibilityState === 'visible') {
          await fetchState(session);
        }
        scheduleNext();
      }, baseMs + backoff + jitter);
    };

    scheduleNext();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchState(session);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [session, snapshot?.phase, fetchState]);

  // Countdown calculation from server clock offset + major threshold announcements only
  const remainingSeconds =
    snapshot?.phaseEndsAt != null
      ? Math.max(0, (snapshot.phaseEndsAt - (nowTick + serverOffsetRef.current)) / 1000)
      : null;

  useEffect(() => {
    if (!snapshot || snapshot.phase !== 'PLANNING' || remainingSeconds === null) return;
    const keyBase = `${snapshot.matchId}:r${snapshot.roundIndex}`;
    if (remainingSeconds <= 30 && remainingSeconds > 28 && !announcedThresholdsRef.current.has(`${keyBase}:30`)) {
      announcedThresholdsRef.current.add(`${keyBase}:30`);
      setAnnouncement('30 seconds remaining in planning.');
    }
    if (remainingSeconds <= 10 && remainingSeconds > 8 && !announcedThresholdsRef.current.has(`${keyBase}:10`)) {
      announcedThresholdsRef.current.add(`${keyBase}:10`);
      setAnnouncement('10 seconds remaining in planning.');
    }
  }, [remainingSeconds, snapshot]);

  // Action wrappers
  const runAuthed = useCallback(
    async (
      command: Parameters<typeof sendGameCommand>[0]['command'],
      payload: Record<string, unknown> = {},
      requestId?: string,
    ): Promise<ClientSnapshot | null> => {
      if (!session) return null;
      setBusy(true);
      try {
        const res = await sendGameCommand({
          command,
          roomCode: session.roomCode,
          matchId: snapshot?.matchId,
          token: session.token,
          requestId,
          payload,
        });
        if (res.snapshot) {
          applySnapshot(res.snapshot, res.serverNow);
          return res.snapshot;
        }
        return null;
      } catch (err) {
        const info = formatClientError(err);
        soundEngine.playTone('warn');
        notify(info.nextAction ? `${info.message} ${info.nextAction}` : info.message);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [session, snapshot?.matchId, applySnapshot, notify],
  );

  const handleCreateRoom = async (data: { nickname: string; avatar: AvatarId; role: RoleId }) => {
    setBusy(true);
    setHomeError(null);
    updatePrefs({ lastNickname: data.nickname, lastAvatar: data.avatar, lastRole: data.role });
    try {
      const res = await sendGameCommand({ command: 'createRoom', payload: data });
      if (res.session && res.snapshot) {
        const stored: StoredSession = {
          roomCode: res.session.roomCode,
          seatId: res.session.seatId,
          token: res.session.token,
          nickname: data.nickname,
          savedAt: Date.now(),
        };
        saveSession(stored);
        setSession(stored);
        applySnapshot(res.snapshot, res.serverNow);
        setRoute({ view: 'room', roomCode: res.session.roomCode });
        pushPath(`/room/${res.session.roomCode}`);
        soundEngine.playTone('confirm');
      }
    } catch (err) {
      setHomeError(formatClientError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (data: { roomCode: string; nickname: string; avatar: AvatarId; role: RoleId }) => {
    setBusy(true);
    setHomeError(null);
    updatePrefs({ lastNickname: data.nickname, lastAvatar: data.avatar, lastRole: data.role });
    const joinAttemptId = generateRequestId('join');
    try {
      const res = await sendGameCommand({
        command: 'joinRoom',
        roomCode: data.roomCode,
        payload: {
          nickname: data.nickname,
          avatar: data.avatar,
          role: data.role,
          joinAttemptId,
        },
      });
      if (res.session && res.snapshot) {
        const stored: StoredSession = {
          roomCode: res.session.roomCode,
          seatId: res.session.seatId,
          token: res.session.token,
          nickname: data.nickname,
          savedAt: Date.now(),
        };
        saveSession(stored);
        setSession(stored);
        applySnapshot(res.snapshot, res.serverNow);
        setRoute({ view: 'room', roomCode: res.session.roomCode });
        pushPath(`/room/${res.session.roomCode}`);
        soundEngine.playTone('confirm');
      }
    } catch (err) {
      setHomeError(formatClientError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEditDraftSlot = async (slot: 1 | 2, action: PlannedAction) => {
    if (!session || !snapshot) return;
    soundEngine.playTone('click');
    const nextSlots: [PlannedAction, PlannedAction] = [
      slot === 1 ? action : localDraftSlots[0],
      slot === 2 ? action : localDraftSlots[1],
    ];
    setLocalDraftSlots(nextSlots);
    setDraftDirty(true);
    const seq = ++draftSeqRef.current;
    setSavingDraft(true);
    try {
      const res = await sendGameCommand({
        command: 'saveDraft',
        roomCode: session.roomCode,
        matchId: snapshot.matchId,
        token: session.token,
        payload: { slots: nextSlots },
      });
      if (res.snapshot) {
        applySnapshot(res.snapshot, res.serverNow);
      }
      if (seq === draftSeqRef.current) {
        setDraftDirty(false);
      }
    } catch (err) {
      const info = formatClientError(err);
      notify(info.message);
    } finally {
      if (seq === draftSeqRef.current) {
        setSavingDraft(false);
      }
    }
  };

  const handleLockPlan = async () => {
    if (!session || !snapshot) return;
    // Save latest local slots before locking so server always locks the exact displayed draft
    if (draftDirty) {
      await sendGameCommand({
        command: 'saveDraft',
        roomCode: session.roomCode,
        matchId: snapshot.matchId,
        token: session.token,
        payload: { slots: localDraftSlots },
      }).catch(() => {});
      setDraftDirty(false);
    }
    const snap = await runAuthed('lockPlan', {});
    if (snap) soundEngine.playTone('lock');
  };

  const handleSendPing = async (type: PingType, target: SelectedTarget) => {
    soundEngine.playTone('ping');
    await runAuthed('ping', {
      type,
      targetType: target ? target.kind : 'none',
      targetId: target ? target.id : null,
    });
  };

  const handleLeave = async () => {
    if (session) {
      await sendGameCommand({
        command: 'leave',
        roomCode: session.roomCode,
        token: session.token,
        payload: {},
      }).catch(() => {});
    }
    saveSession(null);
    setSession(null);
    setSnapshot(null);
    setHomeError(null);
    setRoute({ view: 'home' });
    pushPath('/');
  };

  const handleClearLocalSession = () => {
    saveSession(null);
    setSession(null);
    setSnapshot(null);
    setSettingsOpen(false);
    setRoute({ view: 'home' });
    pushPath('/');
    notify('Local session cleared.');
  };

  // Determine active view
  let content;
  if (route.view === 'tutorial') {
    content = (
      <TutorialView
        onBack={() => {
          setRoute({ view: 'home' });
          pushPath('/');
        }}
      />
    );
  } else if (session && snapshot) {
    if (snapshot.phase === 'LOBBY') {
      content = (
        <LobbyView
          snapshot={snapshot}
          busy={busy}
          onChooseRole={(role) => void runAuthed('chooseRole', { role })}
          onToggleReady={(ready) => void runAuthed('setReady', { ready })}
          onUpdateSettings={(patch) => void runAuthed('updateSettings', patch)}
          onStartMatch={() => void runAuthed('startMatch', {})}
          onRemoveSeat={(seatId) => void runAuthed('removeSeat', { seatId })}
          onLeave={() => void handleLeave()}
          onOpenRules={() => setRulesOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onNotify={notify}
        />
      );
    } else if (snapshot.phase === 'FINISHED') {
      content = (
        <ResultsView
          snapshot={snapshot}
          busy={busy}
          onRematch={() => void runAuthed('rematch', {})}
          onLeave={() => void handleLeave()}
        />
      );
    } else {
      content = (
        <MatchView
          snapshot={snapshot}
          remainingSeconds={remainingSeconds}
          localDraftSlots={localDraftSlots}
          draftDirty={draftDirty}
          savingDraft={savingDraft}
          busy={busy}
          connectionStatus={connectionStatus}
          mapMode={prefs.mapMode}
          graphicsTier={prefs.graphicsTier}
          reducedMotion={prefs.reducedMotion}
          soundEnabled={prefs.soundEnabled}
          onChangeMapMode={(mapMode) => updatePrefs({ mapMode })}
          onToggleSound={() => updatePrefs({ soundEnabled: !prefs.soundEnabled })}
          onEditDraftSlot={(slot, act) => void handleEditDraftSlot(slot, act)}
          onLockPlan={() => void handleLockPlan()}
          onUnlockPlan={() => void runAuthed('unlockPlan', {})}
          onAcknowledge={() => void runAuthed('acknowledge', {})}
          onSkipAbsent={() => void runAuthed('skipAbsent', {})}
          onSendPing={(type, target) => void handleSendPing(type, target)}
          onOpenRules={() => setRulesOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onLeave={() => void handleLeave()}
          onNotify={notify}
        />
      );
    }
  } else if (session && !snapshot) {
    content = (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
        <div className="panel panel-pad" style={{ maxWidth: 420, display: 'grid', gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Reconnecting to room {session.roomCode}…</h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Restoring your crew seat and latest authoritative match state.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void fetchState(session)}>
              Retry Now
            </button>
            <button type="button" className="btn btn-sm" onClick={handleClearLocalSession}>
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  } else {
    const prefillCode =
      route.view === 'room' ? route.roomCode : route.view === 'home' ? route.joinCode : '';
    content = (
      <HomeView
        initialJoinCode={prefillCode}
        defaultNickname={prefs.lastNickname}
        defaultAvatar={prefs.lastAvatar}
        defaultRole={prefs.lastRole}
        busy={busy}
        error={homeError}
        onCreateRoom={(d) => void handleCreateRoom(d)}
        onJoinRoom={(d) => void handleJoinRoom(d)}
        onOpenRules={() => setRulesOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenTutorial={() => {
          setRoute({ view: 'tutorial' });
          pushPath('/tutorial');
        }}
      />
    );
  }

  return (
    <>
      {content}

      {/* Polite screen-reader live announcer (phase changes & major thresholds only) */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        prefs={prefs}
        onUpdatePrefs={updatePrefs}
        hasSession={Boolean(session)}
        onClearLocalSession={handleClearLocalSession}
      />

      {/* Non-intrusive toast notifications */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}
