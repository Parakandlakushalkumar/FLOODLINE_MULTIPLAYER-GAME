import { useState } from 'react';
import { ArrowRight, BookOpen, Compass, Play, Settings, Users } from 'lucide-react';
import {
  AVATAR_IDS,
  DEFAULT_PLANNING_SECONDS,
  MAX_NICKNAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROLES,
  ROOM_CODE_LENGTH,
  SIMULATION_DISCLAIMER,
  TOTAL_ROUNDS,
  type AvatarId,
  type RoleId,
} from '@shared/game/constants';
import { AvatarIcon, BrandLogo, RoleIcon } from '@/components/Icons';

interface HomeViewProps {
  initialJoinCode?: string;
  defaultNickname: string;
  defaultAvatar: AvatarId;
  defaultRole: RoleId;
  busy: boolean;
  error: { message: string; nextAction?: string } | null;
  onCreateRoom: (data: { nickname: string; avatar: AvatarId; role: RoleId }) => void;
  onJoinRoom: (data: { roomCode: string; nickname: string; avatar: AvatarId; role: RoleId }) => void;
  onOpenRules: () => void;
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
}

function DeltaPreviewGraphic() {
  return (
    <div className="preview-card" aria-hidden="true">
      <svg viewBox="0 0 560 360" style={{ width: '100%', height: '100%', display: 'block' }}>
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#091b2e" />
            <stop offset="100%" stopColor="#05111f" />
          </linearGradient>
          <linearGradient id="water" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0c4a6e" />
            <stop offset="100%" stopColor="#0d9488" />
          </linearGradient>
          <linearGradient id="pad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1b3149" />
            <stop offset="100%" stopColor="#102033" />
          </linearGradient>
        </defs>
        <rect width="560" height="360" fill="url(#sky)" />
        {/* Soft horizon glow */}
        <ellipse cx="420" cy="60" rx="220" ry="90" fill="rgba(56,189,248,0.12)" />
        {/* West river sweep */}
        <path d="M0 190 Q120 160 155 245 T210 360 L0 360 Z" fill="url(#water)" opacity="0.88" />
        {/* Isometric slab */}
        <polygon points="105,215 315,105 510,185 300,305" fill="#0d1e30" stroke="rgba(125,211,252,0.28)" strokeWidth="1.5" />
        {/* Stylized district blocks */}
        {[
          { x: 205, y: 175, c: '#38bdf8', h: 26, label: 'HG' },
          { x: 280, y: 145, c: '#22d3ee', h: 36, label: 'NM' },
          { x: 355, y: 165, c: '#f8fafc', h: 42, label: 'CC' },
          { x: 425, y: 192, c: '#34d399', h: 30, label: 'ED' },
          { x: 185, y: 232, c: '#f59e0b', h: 24, label: 'RB' },
          { x: 265, y: 215, c: '#f59e0b', h: 34, label: 'CH' },
          { x: 340, y: 235, c: '#22d3ee', h: 22, label: 'TJ' },
          { x: 405, y: 255, c: '#22d3ee', h: 28, label: 'SW' },
        ].map((b) => (
          <g key={b.label} transform={`translate(${b.x}, ${b.y})`}>
            <polygon points="-28,0 0,-14 28,0 0,14" fill="url(#pad)" stroke={b.c} strokeWidth="1.6" />
            <rect x="-12" y={-b.h} width="24" height={b.h} rx="2" fill="#233b56" stroke="rgba(241,245,249,0.25)" />
            <rect x="-8" y={-b.h + 8} width="16" height="5" rx="1" fill="#fde68a" opacity="0.72" />
            <text y="26" textAnchor="middle" fill="#cbd5e1" fontSize="9.5" fontWeight="700">
              {b.label}
            </text>
          </g>
        ))}
        {/* Diagonal rain streaks */}
        {[60, 120, 185, 250, 320, 395, 460, 515].map((x, i) => (
          <line
            key={x}
            x1={x}
            y1={(i * 37) % 140}
            x2={x - 24}
            y2={((i * 37) % 140) + 54}
            stroke="rgba(186,230,253,0.2)"
            strokeWidth="1.2"
          />
        ))}
        {/* Caption bar */}
        <rect x="20" y="20" width="206" height="32" rx="16" fill="rgba(7,15,27,0.78)" stroke="rgba(125,211,252,0.35)" />
        <circle cx="38" cy="36" r="5" fill="#2dd4bf" />
        <text x="51" y="40" fill="#e2e8f0" fontSize="11.5" fontWeight="700">
          NERALU DELTA · 8 DISTRICTS
        </text>
        <text x="24" y="340" fill="rgba(186,230,253,0.68)" fontSize="11" fontWeight="600">
          3D WebGL tactical map + 2D schematic fallback
        </text>
      </svg>
    </div>
  );
}

export function HomeView({
  initialJoinCode = '',
  defaultNickname,
  defaultAvatar,
  defaultRole,
  busy,
  error,
  onCreateRoom,
  onJoinRoom,
  onOpenRules,
  onOpenSettings,
  onOpenTutorial,
}: HomeViewProps) {
  const [nickname, setNickname] = useState(defaultNickname);
  const [avatar, setAvatar] = useState<AvatarId>(defaultAvatar);
  const [role, setRole] = useState<RoleId>(defaultRole);
  const [joinCode, setJoinCode] = useState(initialJoinCode.toUpperCase());
  const [mode, setMode] = useState<'create' | 'join'>(initialJoinCode ? 'join' : 'create');

  const approxMinutes = Math.round(((DEFAULT_PLANNING_SECONDS + 20) * TOTAL_ROUNDS) / 60);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNick = nickname.trim();
    if (!cleanNick) return;
    if (mode === 'create') {
      onCreateRoom({ nickname: cleanNick, avatar, role });
    } else {
      onJoinRoom({ roomCode: joinCode.trim().toUpperCase(), nickname: cleanNick, avatar, role });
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
            <span className="brand-sub">DELTA DISPATCH</span>
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onOpenTutorial}>
            <Play size={15} aria-hidden="true" />
            Solo Tutorial
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onOpenRules}>
            <BookOpen size={15} aria-hidden="true" />
            How to Play
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onOpenSettings} aria-label="Settings">
            <Settings size={16} aria-hidden="true" />
            Settings
          </button>
        </div>
      </header>

      <main className="home-shell">
        <section className="home-hero">
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="chip chip-info">
                <Users size={13} aria-hidden="true" /> {MIN_PLAYERS}–{MAX_PLAYERS} Players
              </span>
              <span className="chip">
                <Compass size={13} aria-hidden="true" /> {TOTAL_ROUNDS} Rounds · ~{approxMinutes}–5 min
              </span>
              <span className="chip chip-good">No account or download</span>
            </div>

            <h1 className="home-title">
              Keep Neralu connected <span style={{ color: 'var(--accent-teal)' }}>through the surge.</span>
            </h1>
            <p className="home-lead">
              Coordinate a shared flood-response crew across eight coastal delta districts. Spend limited resources,
              protect critical corridors, and restore supply routes together before Round 3 ends.
            </p>

            {/* Primary Create / Join Card */}
            <form onSubmit={handleSubmit} className="panel panel-pad" style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }} role="tablist" aria-label="Join or create room">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'create'}
                  className={`btn btn-sm ${mode === 'create' ? 'btn-primary' : ''}`}
                  onClick={() => setMode('create')}
                >
                  Create Room
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'join'}
                  className={`btn btn-sm ${mode === 'join' ? 'btn-primary' : ''}`}
                  onClick={() => setMode('join')}
                >
                  Join Room
                </button>
              </div>

              {error && (
                <div className="banner banner-error" role="alert">
                  <div>
                    <strong>{error.message}</strong>
                    {error.nextAction && <div style={{ fontSize: '0.82rem', marginTop: 2 }}>{error.nextAction}</div>}
                  </div>
                </div>
              )}

              <div className="field">
                <label htmlFor="home-nickname" className="field-label">
                  Crew Nickname (no real name or email needed)
                </label>
                <input
                  id="home-nickname"
                  className="input"
                  type="text"
                  required
                  maxLength={MAX_NICKNAME_LENGTH}
                  placeholder="e.g. Asha"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  autoComplete="nickname"
                />
              </div>

              {mode === 'join' && (
                <div className="field">
                  <label htmlFor="home-room-code" className="field-label">
                    6-Character Room Code
                  </label>
                  <input
                    id="home-room-code"
                    className="input input-code"
                    type="text"
                    required
                    maxLength={ROOM_CODE_LENGTH}
                    minLength={ROOM_CODE_LENGTH}
                    placeholder="ABCD23"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH))}
                    autoComplete="off"
                  />
                </div>
              )}

              <div className="field">
                <span className="field-label">Avatar Emblem</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {AVATAR_IDS.map((av) => (
                    <button
                      key={av}
                      type="button"
                      className={`btn btn-sm ${avatar === av ? 'btn-primary' : ''}`}
                      aria-label={`Avatar ${av}`}
                      aria-pressed={avatar === av}
                      style={{ minWidth: 44, padding: 0 }}
                      onClick={() => setAvatar(av)}
                    >
                      <AvatarIcon avatar={av} size={17} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <label htmlFor="home-role" className="field-label">
                  Preferred Role (changeable in lobby)
                </label>
                <select
                  id="home-role"
                  className="select"
                  value={role}
                  onChange={(e) => setRole(e.target.value as RoleId)}
                >
                  {ROLES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} — {r.perkLabel}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-lg btn-block"
                disabled={busy || !nickname.trim() || (mode === 'join' && joinCode.trim().length !== ROOM_CODE_LENGTH)}
              >
                {busy
                  ? mode === 'create'
                    ? 'Creating Room…'
                    : 'Joining Room…'
                  : mode === 'create'
                    ? 'Create Room & Get Code'
                    : 'Join Room Lobby'}
                {!busy && <ArrowRight size={18} aria-hidden="true" />}
              </button>
            </form>
          </div>

          <div style={{ display: 'grid', gap: 14 }}>
            <DeltaPreviewGraphic />
            <div className="role-grid">
              {ROLES.map((r) => (
                <div key={r.id} className="panel panel-pad" style={{ padding: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, color: r.accentColor }}>
                    <RoleIcon role={r.id} size={15} />
                    <span>{r.name}</span>
                  </div>
                  <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{r.perkLabel}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <footer
          style={{
            marginTop: 28,
            paddingTop: 14,
            borderTop: '1px solid var(--border-subtle)',
            color: 'var(--text-muted)',
            fontSize: '0.8rem',
            display: 'flex',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ maxWidth: 760 }}>{SIMULATION_DISCLAIMER}</span>
          <span>Original educational game · Zero ads or trackers</span>
        </footer>
      </main>
    </div>
  );
}
