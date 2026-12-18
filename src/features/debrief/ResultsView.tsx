import { Award, CheckCircle2, Home, RotateCcw, Trophy } from 'lucide-react';
import { ROLES, ROUND_TITLES, SIMULATION_DISCLAIMER } from '@shared/game/constants';
import type { ClientSnapshot } from '@shared/game/types';
import { BrandLogo, RoleIcon } from '@/components/Icons';

interface ResultsViewProps {
  snapshot: ClientSnapshot;
  busy: boolean;
  onRematch: () => void;
  onLeave: () => void;
}

export function ResultsView({ snapshot, busy, onRematch, onLeave }: ResultsViewProps) {
  const results = snapshot.finalResults;
  const isHost = snapshot.selfSeatId === snapshot.hostSeatId;

  if (!results) return null;

  const points = [results.initialScore, ...results.roundScores];
  const labels = ['Start', 'R1', 'R2', 'R3'];
  const chartW = 520;
  const chartH = 160;
  const padX = 42;
  const padY = 22;

  const coords = points.map((val, idx) => {
    const x = padX + (idx * (chartW - padX * 2)) / Math.max(1, points.length - 1);
    const y = chartH - padY - (val / 100) * (chartH - padY * 2);
    return { x, y, val, label: labels[idx] ?? `R${idx}` };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const mvpNames = results.standings.filter((s) => s.isMvp).map((s) => s.nickname);

  return (
    <div style={{ minHeight: '100vh' }}>
      <header className="app-topbar">
        <div className="brand-mark">
          <span className="brand-badge">
            <BrandLogo />
          </span>
          <span>
            FLOODLINE
            <span className="brand-sub">FINAL REPORT · {snapshot.roomCode}</span>
          </span>
        </div>
        <button type="button" className="btn btn-sm" onClick={onLeave}>
          <Home size={15} aria-hidden="true" />
          Home
        </button>
      </header>

      <main className="lobby-shell" style={{ maxWidth: 1020 }}>
        {/* Hero Team Outcome */}
        <section
          className="panel panel-pad"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 20,
            alignItems: 'center',
          }}
        >
          <div>
            <span
              className={`chip ${
                results.rating.tone === 'good'
                  ? 'chip-good'
                  : results.rating.tone === 'ok'
                    ? 'chip-info'
                    : results.rating.tone === 'warn'
                      ? 'chip-warn'
                      : 'chip-alert'
              }`}
            >
              <Trophy size={13} aria-hidden="true" /> Team Outcome
            </span>
            <h1 style={{ margin: '10px 0 6px', fontSize: 'clamp(1.8rem, 3.6vw, 2.5rem)' }}>
              {results.rating.label}
            </h1>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              All three simulated rounds ({ROUND_TITLES.join(', ')}) are complete for Neralu.
            </p>
          </div>

          <div style={{ display: 'flex', gap: 16, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ textAlign: 'center', padding: '12px 18px', borderRadius: 12, background: 'rgba(7,15,27,0.65)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Final Score</div>
              <div className="tabular" style={{ fontSize: '2.2rem', fontWeight: 800, color: 'var(--accent-cyan)' }}>
                {results.finalScore}
              </div>
            </div>
            <div style={{ textAlign: 'center', padding: '12px 18px', borderRadius: 12, background: 'rgba(7,15,27,0.65)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Change</div>
              <div
                className="tabular"
                style={{
                  fontSize: '2.2rem',
                  fontWeight: 800,
                  color: results.improvement >= 0 ? 'var(--accent-emerald)' : 'var(--accent-rose)',
                }}
              >
                {results.improvement >= 0 ? `+${results.improvement}` : results.improvement}
              </div>
            </div>
          </div>
        </section>

        <div className="lobby-grid">
          {/* Round Progression Chart + Table */}
          <section className="panel panel-pad" style={{ display: 'grid', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: '1.08rem' }}>Resilience Score Progression</h2>
            <svg viewBox={`0 0 ${chartW} ${chartH}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label={`Score trend: ${points.map((v, i) => `${labels[i]} ${v}`).join(', ')}`}>
              {[0, 40, 60, 80, 100].map((tick) => {
                const y = chartH - padY - (tick / 100) * (chartH - padY * 2);
                return (
                  <g key={tick}>
                    <line x1={padX} y1={y} x2={chartW - padX} y2={y} stroke="rgba(148,197,232,0.16)" strokeDasharray="4 4" />
                    <text x={padX - 8} y={y + 4} textAnchor="end" fill="#7f98b3" fontSize="10.5">
                      {tick}
                    </text>
                  </g>
                );
              })}
              <polyline fill="none" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={polyline} />
              {coords.map((c) => (
                <g key={c.label}>
                  <circle cx={c.x} cy={c.y} r="6" fill="#0b1625" stroke="#2dd4bf" strokeWidth="3" />
                  <text x={c.x} y={c.y - 12} textAnchor="middle" fill="#f1f5f9" fontSize="11.5" fontWeight="700">
                    {c.val}
                  </text>
                  <text x={c.x} y={chartH - 4} textAnchor="middle" fill="#94a3b8" fontSize="11">
                    {c.label}
                  </text>
                </g>
              ))}
            </svg>

            <table className="data-table">
              <thead>
                <tr>
                  <th>Stage</th>
                  <th>Score</th>
                  <th>Budget Used</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Initial City</td>
                  <td className="tabular">{results.initialScore}</td>
                  <td>—</td>
                </tr>
                {snapshot.roundResults.map((rr) => (
                  <tr key={rr.roundIndex}>
                    <td>
                      Round {rr.roundIndex + 1}: {ROUND_TITLES[rr.roundIndex]}
                    </td>
                    <td className="tabular">{rr.scoreAfterResolution}</td>
                    <td className="tabular">
                      {rr.budgetSpent} / {rr.budgetTotal}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Individual Contributions & MVP */}
          <section className="panel panel-pad" style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.08rem' }}>Individual Contribution &amp; MVP</h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                {results.isZeroTie
                  ? `Shared MVP Tie (0 pts): ${mvpNames.join(', ')}`
                  : mvpNames.length > 1
                    ? `Co-MVPs (${results.mvpPoints} pts): ${mvpNames.join(', ')}`
                    : `MVP (${results.mvpPoints} pts): ${mvpNames[0] ?? 'Crew'}`}
              </p>
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              {results.standings.map((row) => {
                const roleMeta = ROLES.find((r) => r.id === row.role);
                return (
                  <div
                    key={row.seatId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: `1px solid ${row.isMvp ? 'rgba(245, 158, 11, 0.55)' : 'var(--border-subtle)'}`,
                      background: row.isMvp ? 'rgba(120, 53, 15, 0.22)' : 'rgba(7, 15, 27, 0.55)',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                        <span>{row.nickname}</span>
                        {row.isMvp && (
                          <span className="chip chip-warn">
                            <Award size={11} aria-hidden="true" /> {results.isZeroTie ? 'Tied' : 'MVP'}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.79rem', color: roleMeta?.accentColor }}>
                        <RoleIcon role={row.role} size={13} />
                        <span>{roleMeta?.name}</span>
                        <span style={{ color: 'var(--text-muted)' }}>
                          · {row.actionsSucceeded} applied, {row.actionsSkipped} skipped
                        </span>
                      </div>
                    </div>
                    <strong className="tabular" style={{ fontSize: '1.15rem', color: 'var(--accent-cyan)' }}>
                      {row.contributionPoints} pts
                    </strong>
                  </div>
                );
              })}
            </div>
            <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              Contribution points are game abstractions tied to immediate score deltas (Inspect/Protect flat +3), not
              measures of human worth.
            </p>
          </section>
        </div>

        {/* Evidence-based learning summary */}
        <section className="panel panel-pad" style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: '1.08rem' }}>Key Takeaways From This Match</h2>
          {results.learningSummary.map((item, i) => (
            <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <CheckCircle2 size={17} color="#2dd4bf" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <span style={{ color: 'var(--text-secondary)' }}>{item}</span>
            </div>
          ))}
          <div className="banner banner-info" style={{ fontSize: '0.8rem', marginTop: 6 }}>
            <span>{SIMULATION_DISCLAIMER}</span>
          </div>
        </section>

        {/* Actions */}
        <section style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          {isHost ? (
            <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={onRematch}>
              <RotateCcw size={18} aria-hidden="true" />
              Play Again (Rematch Lobby)
            </button>
          ) : (
            <span className="chip chip-info" style={{ padding: '10px 16px' }}>
              Host can start a rematch lobby while keeping your seats
            </span>
          )}
          <button type="button" className="btn btn-lg" onClick={onLeave}>
            <Home size={18} aria-hidden="true" />
            Return to Home
          </button>
        </section>
      </main>
    </div>
  );
}
