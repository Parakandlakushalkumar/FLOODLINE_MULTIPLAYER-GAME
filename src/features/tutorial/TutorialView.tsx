import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Droplets, HeartHandshake, RotateCcw } from 'lucide-react';
import { ACTION_DEFS, SIMULATION_DISCLAIMER } from '@shared/game/constants';
import { computeDistrictScore } from '@shared/game/scoring';

interface TutorialViewProps {
  onBack: () => void;
}

export function TutorialView({ onBack }: TutorialViewProps) {
  const [selected, setSelected] = useState(false);
  const [flood, setFlood] = useState(2);
  const [supported, setSupported] = useState(0);
  const [budget, setBudget] = useState(6);
  const [log, setLog] = useState<string[]>([
    'Canal Homes (CH, pop 120) starts at Flood Level 2, powered, supplied, and reachable from East Depot.',
  ]);

  const breakdown = computeDistrictScore(
    { id: 'CH', flood, power: true, supply: true, protected: false, supported },
    true,
  );

  const applyDrain = () => {
    if (!selected || flood <= 0 || budget < ACTION_DEFS.drain.baseCost) return;
    setFlood((f) => f - 1);
    setBudget((b) => b - ACTION_DEFS.drain.baseCost);
    setLog((prev) => [
      ...prev,
      `Applied Drain (cost ${ACTION_DEFS.drain.baseCost}): Flood dropped from 2 → 1. District score jumped +10 (50 → 60).`,
    ]);
  };

  const applySupport = () => {
    if (!selected || supported >= 120 || budget < ACTION_DEFS.support.baseCost) return;
    setSupported((s) => s + 20);
    setBudget((b) => b - ACTION_DEFS.support.baseCost);
    setLog((prev) => [
      ...prev,
      `Applied Support (cost ${ACTION_DEFS.support.baseCost}): +20 households supported (0 → 20/120). Support score gained floor(40×20/120) = +6 (60 → 66).`,
    ]);
  };

  const reset = () => {
    setSelected(false);
    setFlood(2);
    setSupported(0);
    setBudget(6);
    setLog(['Reset sandbox. Select Canal Homes to begin.']);
  };

  return (
    <div style={{ minHeight: '100vh' }}>
      <header className="app-topbar">
        <button type="button" className="btn btn-sm" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back to Home
        </button>
        <span className="chip chip-warn">Solo Sandbox Tutorial (Non-Networked)</span>
      </header>

      <main className="lobby-shell" style={{ maxWidth: 820 }}>
        <section className="panel panel-pad" style={{ display: 'grid', gap: 14 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Practice One Action Cycle</h1>
            <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)' }}>
              This offline practice example uses exact game scoring rules from Canal Homes. It does not create
              multiplayer rooms or fake achievements.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
            <button
              type="button"
              className="role-card"
              aria-pressed={selected}
              onClick={() => setSelected(true)}
              style={{ padding: 16 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '1.05rem' }}>CH · Canal Homes</strong>
                <span className="chip chip-info tabular">Score {breakdown.total}/100</span>
              </div>
              <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <span className={`chip ${flood >= 2 ? 'chip-warn' : 'chip-info'}`}>Flood {flood}/3</span>
                <span className="chip chip-good">Power ON</span>
                <span className="chip chip-good">Supply OK</span>
                <span className="chip chip-good">Route OK</span>
              </div>
              <div style={{ marginTop: 10, fontSize: '0.84rem', color: 'var(--text-secondary)' }} className="tabular">
                Supported: {supported}/120 households (+{breakdown.supportScore} support pts)
              </div>
              {!selected && (
                <div style={{ marginTop: 10, color: 'var(--accent-cyan)', fontWeight: 600, fontSize: '0.85rem' }}>
                  Step 1: Click here to select Canal Homes
                </div>
              )}
            </button>

            <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
              <div className="chip chip-info" style={{ justifyContent: 'space-between', padding: '6px 12px' }}>
                <span>Practice Budget Remaining</span>
                <strong className="tabular">{budget} / 6</strong>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!selected || flood <= 1 || budget < ACTION_DEFS.drain.baseCost}
                onClick={applyDrain}
              >
                <Droplets size={16} aria-hidden="true" />
                Step 2: Drain (Cost {ACTION_DEFS.drain.baseCost})
              </button>
              <button
                type="button"
                className="btn btn-emerald"
                disabled={!selected || flood > 1 || supported >= 20 || budget < ACTION_DEFS.support.baseCost}
                onClick={applySupport}
              >
                <HeartHandshake size={16} aria-hidden="true" />
                Step 3: Support (Cost {ACTION_DEFS.support.baseCost})
              </button>
              <button type="button" className="btn btn-sm" onClick={reset}>
                <RotateCcw size={14} aria-hidden="true" />
                Reset Tutorial
              </button>
            </div>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 8,
              border: '1px solid var(--border-subtle)',
              background: 'rgba(7, 15, 27, 0.55)',
              display: 'grid',
              gap: 6,
            }}
          >
            <strong style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Outcome Log</strong>
            {log.map((line, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, fontSize: '0.88rem' }}>
                <CheckCircle2 size={15} color="#34d399" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                <span>{line}</span>
              </div>
            ))}
          </div>

          <div className="banner banner-info" style={{ fontSize: '0.82rem' }}>
            <span>{SIMULATION_DISCLAIMER}</span>
          </div>
        </section>
      </main>
    </div>
  );
}
