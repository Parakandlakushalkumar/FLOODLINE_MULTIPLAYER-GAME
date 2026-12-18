import { useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Crown,
  LogOut,
  Play,
  Settings,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  MAX_PLAYERS,
  PLANNING_DURATION_OPTIONS,
  ROLES,
  type RoleId,
} from '@shared/game/constants';
import { canStartMatch } from '@shared/game/engine';
import type { ClientSnapshot } from '@shared/game/types';
import { AvatarIcon, BrandLogo, RoleIcon } from '@/components/Icons';

interface LobbyViewProps {
  snapshot: ClientSnapshot;
  busy: boolean;
  onChooseRole: (role: RoleId) => void;
  onToggleReady: (ready: boolean) => void;
  onUpdateSettings: (patch: { planningDurationSeconds: 60 | 90 | 0 }) => void;
  onStartMatch: () => void;
  onRemoveSeat: (seatId: string) => void;
  onLeave: () => void;
  onOpenRules: () => void;
  onOpenSettings: () => void;
  onNotify: (msg: string) => void;
}

export function LobbyView({
  snapshot,
  busy,
  onChooseRole,
  onToggleReady,
  onUpdateSettings,
  onStartMatch,
  onRemoveSeat,
  onLeave,
  onOpenRules,
  onOpenSettings,
  onNotify,
}: LobbyViewProps) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const self = snapshot.roster.find((s) => s.seatId === snapshot.selfSeatId) ?? null;
  const isHost = Boolean(self && self.seatId === snapshot.hostSeatId);

  // Share link intentionally contains ONLY the room code — never the session token.
  const shareUrl = `${window.location.origin}/room/${snapshot.roomCode}`;

  const startGate = canStartMatch({
    ...snapshot,
    lastActivityAt: snapshot.updatedAt,
    drafts: {},
    skipAbsenceVotes: snapshot.skipAbsenceVotes,
  });

  const copyText = async (value: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      onNotify(kind === 'code' ? `Copied room code ${value}.` : 'Copied share link (contains room code only).');
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      onNotify('Select and copy the text manually.');
    }
  };

  return (
    <div style={{ minHeight: '100vh' }}>
      <header className="app-topbar">
        <div className="brand-mark">
          <span className="brand-badge">
            <BrandLogo />
          </span>
          <span>
            FLOODLINE
            <span className="brand-sub">LOBBY · {snapshot.roomCode}</span>
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onOpenRules}>
            <BookOpen size={15} aria-hidden="true" />
            Rules
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onOpenSettings}>
            <Settings size={15} aria-hidden="true" />
            Settings
          </button>
          <button type="button" className="btn btn-sm btn-danger" onClick={onLeave} disabled={busy}>
            <LogOut size={15} aria-hidden="true" />
            Leave
          </button>
        </div>
      </header>

      <main className="lobby-shell">
        {snapshot.lastHostMigrationNotice && (
          <div className="banner banner-info" role="status">
            <span>{snapshot.lastHostMigrationNotice}</span>
          </div>
        )}

        {/* Room Code & Share Panel */}
        <section className="panel panel-pad" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 700 }}>
              Room Code (Share with friends)
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
              <span className="mono" style={{ fontSize: 'clamp(1.7rem, 4vw, 2.3rem)', fontWeight: 800, letterSpacing: '0.18em', color: 'var(--accent-cyan)' }}>
                {snapshot.roomCode}
              </span>
              <span className="chip chip-info tabular">
                <Users size={13} aria-hidden="true" /> {snapshot.roster.length} / {MAX_PLAYERS} Seats
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => copyText(snapshot.roomCode, 'code')}>
              {copied === 'code' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              Copy Code
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => copyText(shareUrl, 'link')}>
              {copied === 'link' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              Copy Invite Link
            </button>
          </div>
        </section>

        <div className="lobby-grid">
          {/* Role Selection & Roster */}
          <div style={{ display: 'grid', gap: 16 }}>
            <section className="panel panel-pad" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: '1.08rem' }}>Choose Your Crew Role</h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Duplicates allowed · all actions open</span>
              </div>
              <div className="role-grid">
                {ROLES.map((r) => {
                  const active = self?.role === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      className="role-card"
                      aria-pressed={active}
                      disabled={busy}
                      onClick={() => onChooseRole(r.id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, color: r.accentColor }}>
                          <RoleIcon role={r.id} size={16} />
                          {r.name}
                        </span>
                        {active && <span className="chip chip-info">Selected</span>}
                      </div>
                      <p style={{ margin: '6px 0 4px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{r.summary}</p>
                      <div style={{ fontSize: '0.78rem', color: 'var(--accent-teal)', fontWeight: 600 }}>{r.perkLabel}</div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="panel panel-pad" style={{ display: 'grid', gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: '1.08rem' }}>Crew Roster</h2>
              <div style={{ display: 'grid', gap: 8 }}>
                {snapshot.roster.map((seat) => {
                  const isMe = seat.seatId === snapshot.selfSeatId;
                  const seatIsHost = seat.seatId === snapshot.hostSeatId;
                  const roleMeta = ROLES.find((r) => r.id === seat.role);
                  return (
                    <div
                      key={seat.seatId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: `1px solid ${isMe ? 'var(--border-strong)' : 'var(--border-subtle)'}`,
                        background: 'rgba(7, 15, 27, 0.58)',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 9,
                            display: 'grid',
                            placeItems: 'center',
                            background: 'var(--bg-panel-elevated)',
                            color: roleMeta?.accentColor ?? 'var(--accent-cyan)',
                          }}
                        >
                          <AvatarIcon avatar={seat.avatar} size={17} />
                        </span>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                            <span>{seat.nickname}</span>
                            {isMe && <span className="chip chip-info">You</span>}
                            {seatIsHost && (
                              <span className="chip chip-warn">
                                <Crown size={11} aria-hidden="true" /> Host
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            {roleMeta?.name} {!seat.connected && '· Offline'}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className={`chip ${seat.ready ? 'chip-good' : ''}`}>
                          {seat.ready ? 'Ready' : 'Not ready'}
                        </span>
                        {isHost && !isMe && (
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            aria-label={`Remove ${seat.nickname}`}
                            onClick={() => {
                              if (window.confirm(`Remove ${seat.nickname} from the lobby?`)) {
                                onRemoveSeat(seat.seatId);
                              }
                            }}
                          >
                            <UserMinus size={15} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right Controls Column */}
          <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
            <section className="panel panel-pad" style={{ display: 'grid', gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: '1.08rem' }}>Match Settings</h2>
              <div className="field">
                <label htmlFor="planning-duration" className="field-label">
                  Planning Timer (per round)
                </label>
                <select
                  id="planning-duration"
                  className="select"
                  disabled={!isHost || busy}
                  value={snapshot.settings.planningDurationSeconds}
                  onChange={(e) =>
                    onUpdateSettings({
                      planningDurationSeconds: Number(e.target.value) as 60 | 90 | 0,
                    })
                  }
                >
                  {PLANNING_DURATION_OPTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec === 0 ? 'Untimed (accessibility mode)' : `${sec} seconds`}
                    </option>
                  ))}
                </select>
                {!isHost && (
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Only the host can change lobby timer settings.
                  </span>
                )}
              </div>

              <div className="banner banner-info" style={{ fontSize: '0.82rem' }}>
                <span>
                  Round budget with <strong>{snapshot.roster.length}</strong> player(s):{' '}
                  <strong className="tabular">{4 * snapshot.roster.length + 4}</strong> resource points per round
                  (formula: 4 × seats + 4).
                </span>
              </div>
            </section>

            <section className="panel panel-pad" style={{ display: 'grid', gap: 10 }}>
              <button
                type="button"
                className={`btn btn-lg btn-block ${self?.ready ? 'btn-amber' : 'btn-emerald'}`}
                disabled={busy || !self}
                onClick={() => onToggleReady(!self?.ready)}
              >
                {self?.ready ? 'Cancel Ready' : 'Mark Ready'}
              </button>

              {isHost ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg btn-block"
                    disabled={busy || !startGate.ok}
                    onClick={onStartMatch}
                  >
                    <Play size={18} aria-hidden="true" />
                    Start Match (3 Rounds)
                  </button>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: startGate.ok ? 'var(--accent-emerald)' : 'var(--text-muted)', textAlign: 'center' }}>
                    {startGate.reason}
                  </p>
                </>
              ) : (
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
                  {startGate.ok
                    ? 'Everyone is ready — waiting for the host to start.'
                    : startGate.reason}
                </p>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
