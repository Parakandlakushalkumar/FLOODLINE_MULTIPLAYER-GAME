import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Lock,
  LogOut,
  Megaphone,
  Settings,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ACTION_DEFS,
  ACTION_TYPES,
  DISTRICT_BY_ID,
  EDGE_BY_ID,
  PING_LABELS,
  PING_TYPES,
  ROLES,
  ROUND_GOALS,
  ROUND_TITLES,
  TOTAL_ROUNDS,
  type ActionType,
  type PingType,
} from '@shared/game/constants';
import { computeActionCost, validateActionTarget } from '@shared/game/actions';
import type { ClientSnapshot, PlannedAction } from '@shared/game/types';
import type { GraphicsTier, MapMode } from '@/lib/storage';
import { ActionIcon, BrandLogo, RoleIcon } from '@/components/Icons';
import { GameMap } from '@/features/map/GameMap';
import type { SelectedTarget } from '@/features/map/SchematicMap';

interface MatchViewProps {
  snapshot: ClientSnapshot;
  remainingSeconds: number | null;
  localDraftSlots: [PlannedAction, PlannedAction];
  draftDirty: boolean;
  savingDraft: boolean;
  busy: boolean;
  connectionStatus: 'ok' | 'intermittent' | 'offline';
  mapMode: MapMode;
  graphicsTier: GraphicsTier;
  reducedMotion: boolean;
  soundEnabled: boolean;
  onChangeMapMode: (mode: MapMode) => void;
  onToggleSound: () => void;
  onEditDraftSlot: (slot: 1 | 2, action: PlannedAction) => void;
  onLockPlan: () => void;
  onUnlockPlan: () => void;
  onAcknowledge: () => void;
  onSkipAbsent: () => void;
  onSendPing: (type: PingType, target: SelectedTarget) => void;
  onOpenRules: () => void;
  onOpenSettings: () => void;
  onLeave: () => void;
  onNotify: (msg: string) => void;
}

function formatClock(sec: number | null): string {
  if (sec === null) return 'Untimed';
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function MatchView({
  snapshot,
  remainingSeconds,
  localDraftSlots,
  draftDirty,
  savingDraft,
  busy,
  connectionStatus,
  mapMode,
  graphicsTier,
  reducedMotion,
  soundEnabled,
  onChangeMapMode,
  onToggleSound,
  onEditDraftSlot,
  onLockPlan,
  onUnlockPlan,
  onAcknowledge,
  onSkipAbsent,
  onSendPing,
  onOpenRules,
  onOpenSettings,
  onLeave,
  onNotify,
}: MatchViewProps) {
  const [selectedTarget, setSelectedTarget] = useState<SelectedTarget>({ kind: 'district', id: 'CH' });
  const [activeSlot, setActiveSlot] = useState<1 | 2>(1);
  const [inspectedRound, setInspectedRound] = useState<number>(snapshot.roundIndex);

  useEffect(() => {
    setActiveSlot(1);
    setInspectedRound(snapshot.roundIndex);
  }, [snapshot.matchId, snapshot.roundIndex]);

  const self = snapshot.roster.find((s) => s.seatId === snapshot.selfSeatId) ?? null;
  const selfRole = self?.role ?? 'surveyor';
  const roleMeta = ROLES.find((r) => r.id === selfRole);
  const isLocked = Boolean(
    snapshot.selfDraft &&
      snapshot.selfDraft.roundIndex === snapshot.roundIndex &&
      snapshot.selfDraft.locked,
  );
  const selfAcked = Boolean(
    self &&
      self.acknowledgedPhase === snapshot.phase &&
      self.acknowledgedRound === snapshot.roundIndex,
  );

  const budgetRemaining = Math.max(0, snapshot.roundBudget - snapshot.roundBudgetSpent);
  const plannedCostEstimate = useMemo(() => {
    let usedDiscount = false;
    let total = 0;
    for (const s of localDraftSlots) {
      const info = computeActionCost(s.type, selfRole, !usedDiscount);
      total += info.finalCost;
      if (info.discountApplied) usedDiscount = true;
    }
    return total;
  }, [localDraftSlots, selfRole]);

  const budgetPct = Math.min(100, (plannedCostEstimate / Math.max(1, snapshot.roundBudget)) * 100);
  const absentSeats = snapshot.roster.filter((s) => !s.connected);
  const roundTitle = ROUND_TITLES[snapshot.roundIndex] ?? `Round ${snapshot.roundIndex + 1}`;
  const roundGoal = ROUND_GOALS[snapshot.roundIndex] ?? '';

  const debriefResult =
    snapshot.roundResults.find((r) => r.roundIndex === inspectedRound) ??
    snapshot.roundResults[snapshot.roundResults.length - 1] ??
    null;

  const targetActionEvaluation = useMemo(() => {
    const out: Record<ActionType, { valid: boolean; reason: string; finalCost: number; discount: boolean }> = {} as Record<
      ActionType,
      { valid: boolean; reason: string; finalCost: number; discount: boolean }
    >;

    const otherSlot = localDraftSlots[activeSlot === 1 ? 1 : 0];
    const otherUsedDiscount =
      otherSlot.type !== 'pass' &&
      Boolean(roleMeta?.discountedActions.includes(otherSlot.type));

    for (const t of ACTION_TYPES) {
      const costInfo = computeActionCost(t, selfRole, !otherUsedDiscount);
      if (t === 'pass') {
        out[t] = { valid: true, reason: 'Leave empty to save budget.', finalCost: 0, discount: false };
        continue;
      }
      if (!selectedTarget) {
        out[t] = { valid: false, reason: 'Select a district or road first.', finalCost: costInfo.finalCost, discount: costInfo.discountApplied };
        continue;
      }
      const action: PlannedAction = {
        slot: activeSlot,
        type: t,
        targetType: selectedTarget.kind,
        targetId: selectedTarget.id,
      };
      const v = validateActionTarget({
        action,
        roundIndex: snapshot.roundIndex,
        seed: snapshot.seed,
        districts: snapshot.districtStates,
        edges: snapshot.edgeStates,
        revealedPreviews: snapshot.revealedPreviews,
      });
      out[t] = { valid: v.valid, reason: v.reason, finalCost: costInfo.finalCost, discount: costInfo.discountApplied };
    }
    return out;
  }, [activeSlot, localDraftSlots, roleMeta, selectedTarget, selfRole, snapshot]);

  const handleAssignAction = (type: ActionType) => {
    if (isLocked || snapshot.phase !== 'PLANNING') return;
    if (type === 'pass') {
      onEditDraftSlot(activeSlot, { slot: activeSlot, type: 'pass', targetType: 'none', targetId: null });
      if (activeSlot === 1) setActiveSlot(2);
      return;
    }
    if (!selectedTarget) {
      onNotify('Select a district or road on the map first.');
      return;
    }
    onEditDraftSlot(activeSlot, {
      slot: activeSlot,
      type,
      targetType: selectedTarget.kind,
      targetId: selectedTarget.id,
    });
    if (activeSlot === 1) setActiveSlot(2);
  };

  const selectedDistrict =
    selectedTarget?.kind === 'district' ? snapshot.districtStates[selectedTarget.id] : null;
  const selectedDistrictDef =
    selectedTarget?.kind === 'district' ? DISTRICT_BY_ID[selectedTarget.id] : null;
  const selectedDistrictScore =
    selectedTarget?.kind === 'district' ? snapshot.districtScores[selectedTarget.id] : null;
  const selectedEdge =
    selectedTarget?.kind === 'edge' ? snapshot.edgeStates[selectedTarget.id] : null;
  const selectedEdgeDef =
    selectedTarget?.kind === 'edge' ? EDGE_BY_ID[selectedTarget.id] : null;

  return (
    <div className="match-shell">
      {/* Sticky Top HUD */}
      <header className="app-topbar">
        <div className="brand-mark">
          <span className="brand-badge">
            <BrandLogo />
          </span>
          <span>
            R{snapshot.roundIndex + 1}/{TOTAL_ROUNDS} · {roundTitle}
            <span className="brand-sub">
              ROOM {snapshot.roomCode} · {snapshot.phase}
            </span>
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {connectionStatus !== 'ok' && (
            <span className={`chip ${connectionStatus === 'offline' ? 'chip-alert' : 'chip-warn'}`}>
              <AlertTriangle size={13} aria-hidden="true" />
              {connectionStatus === 'offline' ? 'Reconnecting…' : 'Slow link'}
            </span>
          )}
          <span className={`chip ${remainingSeconds !== null && remainingSeconds <= 15 ? 'chip-alert' : 'chip-info'} tabular`}>
            <Clock size={13} aria-hidden="true" />
            {formatClock(remainingSeconds)}
          </span>
          <span className="chip chip-good tabular" title="Population-weighted city resilience score">
            Score {snapshot.teamScore}
          </span>
          <span className="chip chip-info tabular" title="Shared resource budget for this round">
            Budget {budgetRemaining}/{snapshot.roundBudget}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
          >
            {soundEnabled ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onOpenRules} aria-label="How to play">
            <BookOpen size={16} aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onOpenSettings} aria-label="Settings">
            <Settings size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => {
              if (window.confirm('Leave this match? You can rejoin with the same browser before the room expires.')) {
                onLeave();
              }
            }}
            aria-label="Leave match"
          >
            <LogOut size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className="match-layout">
        {/* Left: Hero Map + Phase Context Card */}
        <div style={{ display: 'grid', gap: 14 }}>
          {snapshot.lastHostMigrationNotice && (
            <div className="banner banner-info" role="status">
              <span>{snapshot.lastHostMigrationNotice}</span>
            </div>
          )}

          {/* BRIEFING OVERLAY CARD */}
          {snapshot.phase === 'BRIEFING' && snapshot.currentEvent && (
            <section className="panel panel-pad" style={{ borderColor: 'var(--border-strong)', display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="chip chip-warn">
                  Round {snapshot.roundIndex + 1} Briefing {snapshot.roundIndex === 2 ? '· Final Window!' : ''}
                </span>
                <span className="chip chip-info tabular">Fresh Budget: {snapshot.roundBudget}</span>
              </div>
              <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{snapshot.currentEvent.headline}</h1>
              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{snapshot.currentEvent.description}</p>
              <div style={{ display: 'grid', gap: 6 }}>
                {snapshot.currentEvent.effects.map((ef, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '7px 10px',
                      borderRadius: 8,
                      background: 'rgba(7, 15, 27, 0.6)',
                      fontSize: '0.84rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <strong>{ef.targetId}</strong>
                    <span style={{ color: 'var(--text-secondary)' }}>{ef.note}</span>
                    <span className="chip chip-info tabular">
                      {ef.before} → {ef.after}
                    </span>
                  </div>
                ))}
              </div>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--accent-teal)' }}>
                <strong>Crew goal:</strong> {roundGoal}
              </p>

              {snapshot.suggestions.length > 0 && (
                <div style={{ display: 'grid', gap: 6 }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                    Advisory Suggestions (Optional)
                  </span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                    {snapshot.suggestions.map((sg, i) => (
                      <div key={i} className="banner banner-info" style={{ fontSize: '0.82rem' }}>
                        <span>
                          <strong>
                            {ACTION_DEFS[sg.type].label} {sg.targetId}
                          </strong>{' '}
                          (cost {sg.baseCost}): {sg.reason}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" disabled={busy || selfAcked} onClick={onAcknowledge}>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  {selfAcked ? 'Waiting for teammates…' : 'Start Planning'}
                </button>
                {snapshot.settings.untimedMode && absentSeats.length > 0 && (
                  <button type="button" className="btn btn-amber btn-sm" onClick={onSkipAbsent}>
                    Skip absent players ({snapshot.skipAbsenceVotes.length})
                  </button>
                )}
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Acked:{' '}
                  {
                    snapshot.roster.filter(
                      (s) => s.acknowledgedPhase === 'BRIEFING' && s.acknowledgedRound === snapshot.roundIndex,
                    ).length
                  }{' '}
                  / {snapshot.roster.length}
                </span>
              </div>
            </section>
          )}

          {/* DEBRIEF CARD */}
          {(snapshot.phase === 'DEBRIEF' || snapshot.phase === 'RESOLVING') && debriefResult && (
            <section className="panel panel-pad" style={{ borderColor: 'var(--accent-teal)', display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="chip chip-good">
                  Round {debriefResult.roundIndex + 1} Debrief
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  {snapshot.roundResults.map((rr) => (
                    <button
                      key={rr.roundIndex}
                      type="button"
                      className={`btn btn-sm ${inspectedRound === rr.roundIndex ? 'btn-primary' : ''}`}
                      onClick={() => setInspectedRound(rr.roundIndex)}
                    >
                      R{rr.roundIndex + 1}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                <div className="chip chip-info tabular">
                  Before events: {debriefResult.scoreBeforeEvents}
                </div>
                <div className="chip chip-warn tabular">
                  After events: {debriefResult.scoreAfterEvents}
                </div>
                <div className="chip chip-good tabular">
                  After crew: {debriefResult.scoreAfterResolution}
                </div>
                <div className="chip tabular">
                  Budget used: {debriefResult.budgetSpent} / {debriefResult.budgetTotal}
                </div>
              </div>

              <div className="banner banner-info">
                <span>
                  <strong>Takeaway:</strong> {debriefResult.lesson}
                </span>
              </div>

              <div style={{ overflowX: 'auto', maxHeight: 260, overflowY: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Player</th>
                      <th>Action</th>
                      <th>Outcome</th>
                      <th>Cost / Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {debriefResult.entries.map((entry) => (
                      <tr key={entry.id}>
                        <td className="tabular">
                          S{entry.slot} #{entry.orderIndex + 1}
                        </td>
                        <td>{entry.nickname}</td>
                        <td>
                          {ACTION_DEFS[entry.type].label}
                          {entry.targetId ? ` → ${entry.targetId}` : ''}
                        </td>
                        <td style={{ fontSize: '0.82rem' }}>
                          <span
                            className={`chip ${
                              entry.status === 'succeeded'
                                ? 'chip-good'
                                : entry.status === 'skipped'
                                  ? 'chip-warn'
                                  : ''
                            }`}
                            style={{ marginRight: 6 }}
                          >
                            {entry.status}
                          </span>
                          <span style={{ color: 'var(--text-secondary)' }}>
                            {entry.status === 'succeeded' ? entry.stateChangeSummary : entry.reason}
                          </span>
                        </td>
                        <td className="tabular" style={{ whiteSpace: 'nowrap' }}>
                          -{entry.finalCost}
                          {entry.discountApplied ? ' ★' : ''} / +{entry.contributionAwarded}p
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" disabled={busy || selfAcked} onClick={onAcknowledge}>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  {selfAcked
                    ? 'Waiting for teammates…'
                    : snapshot.roundIndex + 1 < TOTAL_ROUNDS
                      ? `Continue to Round ${snapshot.roundIndex + 2}`
                      : 'View Final Results'}
                </button>
                {snapshot.settings.untimedMode && absentSeats.length > 0 && (
                  <button type="button" className="btn btn-amber btn-sm" onClick={onSkipAbsent}>
                    Skip absent players ({snapshot.skipAbsenceVotes.length})
                  </button>
                )}
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Acked:{' '}
                  {
                    snapshot.roster.filter(
                      (s) => s.acknowledgedPhase === 'DEBRIEF' && s.acknowledgedRound === snapshot.roundIndex,
                    ).length
                  }{' '}
                  / {snapshot.roster.length}
                </span>
              </div>
            </section>
          )}

          {/* Hero Interactive Map */}
          <GameMap
            snapshot={snapshot}
            selectedTarget={selectedTarget}
            onSelectTarget={setSelectedTarget}
            mapMode={mapMode}
            onChangeMapMode={onChangeMapMode}
            graphicsTier={graphicsTier}
            reducedMotion={reducedMotion}
            onNotify={onNotify}
          />

          {/* Team Quick Pings */}
          <section className="panel panel-pad" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
              <Megaphone size={15} aria-hidden="true" /> Quick Signal {selectedTarget ? `(${selectedTarget.id})` : ''}:
            </span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {PING_TYPES.map((pt) => (
                <button
                  key={pt}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onSendPing(pt, selectedTarget)}
                >
                  {PING_LABELS[pt]}
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Synchronized Command Column */}
        <aside className="command-column" aria-label="Planning controls and crew status">
          {/* Selected Target Inspector */}
          <section className="panel panel-pad" style={{ display: 'grid', gap: 8 }}>
            {selectedDistrict && selectedDistrictDef && selectedDistrictScore ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong>
                    {selectedDistrictDef.id} · {selectedDistrictDef.name}
                  </strong>
                  <span className="chip chip-info tabular">{selectedDistrictScore.total} / 100</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {selectedDistrictDef.description}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <span className={`chip ${selectedDistrict.flood >= 3 ? 'chip-alert' : selectedDistrict.flood === 2 ? 'chip-warn' : 'chip-info'}`}>
                    Flood {selectedDistrict.flood}/3
                  </span>
                  <span className={`chip ${selectedDistrict.power ? 'chip-good' : 'chip-alert'}`}>
                    Power {selectedDistrict.power ? 'ON' : 'OFF'}
                  </span>
                  <span className={`chip ${selectedDistrict.supply ? 'chip-good' : 'chip-alert'}`}>
                    Supply {selectedDistrict.supply ? 'OK' : 'MISSING'}
                  </span>
                  <span className={`chip ${selectedDistrictScore.reachable ? 'chip-good' : 'chip-warn'}`}>
                    {selectedDistrictScore.reachable ? 'Depot Route OK' : 'Cut Off'}
                  </span>
                  {selectedDistrict.protected && <span className="chip chip-info">Shield Active</span>}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }} className="tabular">
                  Supported households: <strong>{selectedDistrict.supported}</strong> / {selectedDistrictDef.population} (+{selectedDistrictScore.supportScore} pts)
                </div>
                {snapshot.revealedPreviews[selectedDistrictDef.id] && (
                  <div className="banner banner-warn" style={{ fontSize: '0.8rem' }}>
                    <span>{snapshot.revealedPreviews[selectedDistrictDef.id]!.summary}</span>
                  </div>
                )}
              </>
            ) : selectedEdge && selectedEdgeDef ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong>Road {selectedEdgeDef.id}</strong>
                  <span className={`chip ${selectedEdge.operational ? 'chip-good' : 'chip-warn'}`}>
                    {selectedEdge.operational ? 'Operational' : 'Damaged'}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{selectedEdgeDef.label}</p>
                {(snapshot.districtStates[selectedEdgeDef.from].flood >= 3 ||
                  snapshot.districtStates[selectedEdgeDef.to].flood >= 3) && (
                  <div className="banner banner-error" style={{ fontSize: '0.8rem' }}>
                    <span>Impassable due to Flood Level 3 at an endpoint. Drain that district to restore passage.</span>
                  </div>
                )}
              </>
            ) : (
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                Select any district or road on the map to inspect details and choose an action.
              </p>
            )}
          </section>

          {/* Draft Tray & Lock */}
          <section className="panel panel-pad" style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <strong style={{ fontSize: '0.94rem' }}>Your 2-Slot Draft</strong>
              <span className={`chip ${isLocked ? 'chip-good' : draftDirty || savingDraft ? 'chip-warn' : ''}`}>
                {isLocked ? 'Locked' : savingDraft ? 'Saving…' : draftDirty ? 'Draft pending' : 'Saved'}
              </span>
            </div>

            <div className="slot-tray">
              {([1, 2] as const).map((slotNum) => {
                const act = localDraftSlots[slotNum - 1]!;
                return (
                  <button
                    key={slotNum}
                    type="button"
                    className="slot-box"
                    data-active={activeSlot === slotNum && !isLocked}
                    data-filled={act.type !== 'pass'}
                    disabled={isLocked || snapshot.phase !== 'PLANNING'}
                    onClick={() => setActiveSlot(slotNum)}
                  >
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>SLOT {slotNum}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700, marginTop: 4 }}>
                      <ActionIcon type={act.type} size={14} />
                      <span>{ACTION_DEFS[act.type].label}</span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                      {act.targetId ?? 'No target'}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Personal estimated cost vs shared budget */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: 4 }}>
                <span>Your plan estimate</span>
                <span className="tabular">
                  {plannedCostEstimate} / {snapshot.roundBudget} shared
                </span>
              </div>
              <div className="meter-track">
                <div
                  className={`meter-fill ${budgetPct > 85 ? 'meter-fill-alert' : budgetPct > 60 ? 'meter-fill-warn' : ''}`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>

            {snapshot.phase === 'PLANNING' ? (
              isLocked ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8 }}>
                  <div className="btn btn-emerald" style={{ cursor: 'default' }}>
                    <Lock size={15} aria-hidden="true" />
                    Locked
                  </div>
                  <button type="button" className="btn" disabled={busy} onClick={onUnlockPlan}>
                    <Unlock size={15} aria-hidden="true" />
                    Edit Plan
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  disabled={busy || savingDraft}
                  onClick={onLockPlan}
                >
                  <Lock size={16} aria-hidden="true" />
                  Lock Plan
                </button>
              )
            ) : (
              <span className="chip" style={{ justifyContent: 'center', padding: '8px 12px' }}>
                Planning opens after briefing
              </span>
            )}
          </section>

          {/* Action Menu */}
          {snapshot.phase === 'PLANNING' && (
            <section className="panel panel-pad" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ fontSize: '0.94rem' }}>Assign to Slot {activeSlot}</strong>
                {roleMeta && (
                  <span className="chip chip-violet">
                    <RoleIcon role={roleMeta.id} size={12} /> {roleMeta.shortName} -1 perk
                  </span>
                )}
              </div>

              <div className="action-grid">
                {ACTION_TYPES.map((type) => {
                  const def = ACTION_DEFS[type];
                  const ev = targetActionEvaluation[type];
                  const currentAct = localDraftSlots[activeSlot - 1]!;
                  const isAssigned = currentAct.type === type && (type === 'pass' || currentAct.targetId === selectedTarget?.id);
                  return (
                    <button
                      key={type}
                      type="button"
                      className="action-card"
                      data-action={type}
                      aria-pressed={isAssigned}
                      disabled={isLocked || !ev.valid}
                      title={ev.reason}
                      onClick={() => handleAssignAction(type)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 4 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700, fontSize: '0.86rem' }}>
                          <ActionIcon type={type} size={14} />
                          {def.label}
                        </span>
                        <span className={`chip ${ev.discount ? 'chip-violet' : ''} tabular`} style={{ padding: '1px 6px', fontSize: '0.72rem' }}>
                          {ev.finalCost}
                          {ev.discount ? '★' : ''}
                        </span>
                      </div>
                      <span style={{ fontSize: '0.72rem', color: ev.valid ? 'var(--text-secondary)' : '#fda4af', lineHeight: 1.3 }}>
                        {ev.valid ? def.effectSummary : ev.reason}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Teammate Readiness */}
          <section className="panel panel-pad" style={{ display: 'grid', gap: 8 }}>
            <strong style={{ fontSize: '0.9rem' }}>Crew Readiness</strong>
            {snapshot.roster.map((seat) => {
              const d = snapshot.drafts[seat.seatId];
              const locked = Boolean(d && d.roundIndex === snapshot.roundIndex && d.locked);
              const rm = ROLES.find((r) => r.id === seat.role);
              return (
                <div
                  key={seat.seatId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: '0.84rem',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <RoleIcon role={seat.role} size={14} />
                    <strong>{seat.nickname}</strong>
                    <span style={{ fontSize: '0.74rem', color: rm?.accentColor }}>{rm?.shortName}</span>
                    {!seat.connected && <span className="chip chip-alert">Offline</span>}
                  </span>
                  <span className={`chip ${locked ? 'chip-good' : ''} tabular`}>
                    {snapshot.phase === 'PLANNING'
                      ? locked
                        ? 'Locked'
                        : 'Planning'
                      : `${seat.contributionPoints} pts`}
                  </span>
                </div>
              );
            })}
          </section>
        </aside>
      </main>

      {/* Mobile Sticky Action Bar */}
      {snapshot.phase === 'PLANNING' && (
        <div className="mobile-sticky-bar">
          <span className="chip chip-info tabular">
            S{activeSlot} · {plannedCostEstimate}/{snapshot.roundBudget}
          </span>
          {isLocked ? (
            <button type="button" className="btn btn-amber" style={{ flex: 1 }} onClick={onUnlockPlan} disabled={busy}>
              <Unlock size={15} aria-hidden="true" /> Edit Plan
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={onLockPlan}
              disabled={busy || savingDraft}
            >
              <Lock size={15} aria-hidden="true" /> Lock Plan
            </button>
          )}
        </div>
      )}
    </div>
  );
}
