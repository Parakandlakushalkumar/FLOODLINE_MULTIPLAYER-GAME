import {
  ACTION_DEFS,
  ACTION_TYPES,
  BUDGET_BASE,
  BUDGET_PER_SEAT,
  RATING_BANDS,
  ROLES,
  ROUND_TITLES,
  SCORE_WEIGHTS,
  SIMULATION_DISCLAIMER,
  SLOTS_PER_ROUND,
  TOTAL_ROUNDS,
} from '@shared/game/constants';
import { ActionIcon, RoleIcon } from './Icons';
import { Modal } from './Modal';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function RulesModal({ open, onClose }: RulesModalProps) {
  return (
    <Modal open={open} title="How to Play — FLOODLINE: DELTA DISPATCH" onClose={onClose}>
      <div style={{ display: 'grid', gap: 16 }}>
        <section>
          <p style={{ margin: '0 0 8px', color: 'var(--text-secondary)' }}>
            Coordinate a 2–8 player civilian resilience crew across <strong>Neralu</strong>, a fictional coastal river
            delta city of 8 districts and 10 roads. Survive {TOTAL_ROUNDS} simultaneous rounds:{' '}
            <strong>{ROUND_TITLES.join(' → ')}</strong>.
          </p>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Each round runs: <strong>Briefing</strong> (seeded event &amp; fresh budget) → <strong>Planning</strong> (
            {SLOTS_PER_ROUND} slots per player, lock draft) → <strong>Resolution</strong> (deterministic rotating seat
            order) → <strong>Debrief</strong>.
          </p>
        </section>

        <section>
          <h3 style={{ margin: '0 0 8px', fontSize: '1rem' }}>Shared Resource Budget</h3>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Fresh budget every round = <strong className="tabular">{BUDGET_PER_SEAT} × active seats + {BUDGET_BASE}</strong>{' '}
            (example: 2 players = <strong>12</strong>, 4 players = <strong>20</strong>, 8 players = <strong>36</strong>).
            Budget is spent at resolution in rotating seat order (Slot 1 for everyone, then Slot 2). Failed or unaffordable
            actions are skipped and spend <strong>0</strong> resources.
          </p>
        </section>

        <section>
          <h3 style={{ margin: '0 0 8px', fontSize: '1rem' }}>Action Catalog</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Cost</th>
                  <th>Target &amp; Rule</th>
                </tr>
              </thead>
              <tbody>
                {ACTION_TYPES.map((t) => {
                  const def = ACTION_DEFS[t];
                  return (
                    <tr key={t}>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                          <ActionIcon type={t} size={15} />
                          {def.label}
                        </span>
                      </td>
                      <td className="tabular">{def.baseCost}</td>
                      <td style={{ color: 'var(--text-secondary)' }}>{def.shortDesc}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p style={{ margin: '8px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Safe routes run from <strong>East Depot (ED)</strong> over operational roads whose endpoints are both below
            flood level 3. A repaired road remains impassable if either endpoint is at flood level 3.
          </p>
        </section>

        <section>
          <h3 style={{ margin: '0 0 8px', fontSize: '1rem' }}>Crew Roles (Once-per-Round Discount)</h3>
          <p style={{ margin: '0 0 8px', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            Every player can choose any action. Roles give a -1 cost discount (min 1) on your first eligible{' '}
            <strong>successful</strong> action each round. Duplicate roles are allowed.
          </p>
          <div className="role-grid">
            {ROLES.map((r) => (
              <div
                key={r.id}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  border: '1px solid var(--border-subtle)',
                  background: 'rgba(7, 15, 27, 0.5)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: r.accentColor }}>
                  <RoleIcon role={r.id} size={15} />
                  {r.name}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 4 }}>{r.perkLabel}</div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 style={{ margin: '0 0 8px', fontSize: '1rem' }}>Scoring, Example &amp; MVP Ties</h3>
          <p style={{ margin: '0 0 8px', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            Each district scores <strong>0–100</strong>: flood ({SCORE_WEIGHTS.floodLow} if 0–1, {SCORE_WEIGHTS.floodMid}{' '}
            if 2, {SCORE_WEIGHTS.floodHigh} if 3) + power ({SCORE_WEIGHTS.power}) + supply ({SCORE_WEIGHTS.supply}) +
            safe depot route ({SCORE_WEIGHTS.reachable}) +{' '}
            <code className="mono">floor({SCORE_WEIGHTS.supportMax} × supported / population)</code>. Team Score is the
            rounded population-weighted mean.
          </p>
          <div className="banner banner-info" style={{ marginBottom: 8 }}>
            <span>
              <strong>Example (Canal Homes, pop 120):</strong> starts at flood 2, powered, supplied, reachable →{' '}
              <strong>50</strong>. <em>Drain</em> (cost 3) lowers flood to 1 → <strong>60 (+10)</strong>.{' '}
              <em>Support</em> (cost 2) adds 20 households → <code>floor(40×20/120) = 6</code> → <strong>66</strong>.
            </span>
          </div>
          <p style={{ margin: '0 0 6px', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            <strong>Final Ratings:</strong>{' '}
            {RATING_BANDS.map((b) => `${b.label} (${b.min === 0 ? '<40' : `≥${b.min}`})`).join(' · ')}.
          </p>
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            <strong>Contribution &amp; MVP:</strong> Each successful action awards the positive sum of district score
            changes (Inspect or Protect with 0 immediate change award <strong>3 pts</strong>). Top contributor(s) share
            MVP, including an explicit tie if everyone scores 0.
          </p>
        </section>

        <section className="banner banner-warn">
          <span style={{ fontSize: '0.82rem' }}>{SIMULATION_DISCLAIMER}</span>
        </section>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </Modal>
  );
}
