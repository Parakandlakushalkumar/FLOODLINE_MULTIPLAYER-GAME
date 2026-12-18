import type { GraphicsTier, MapMode, UserPreferences } from '@/lib/storage';
import { Modal } from './Modal';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onClearLocalSession?: () => void;
  hasSession?: boolean;
}

export function SettingsModal({
  open,
  onClose,
  prefs,
  onUpdatePrefs,
  onClearLocalSession,
  hasSession,
}: SettingsModalProps) {
  return (
    <Modal open={open} title="Display, Audio & Privacy Settings" onClose={onClose} size="sm">
      <div style={{ display: 'grid', gap: 16 }}>
        <div className="field">
          <span className="field-label">Map Renderer</span>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {(['3d', 'schematic'] as MapMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`btn btn-sm ${prefs.mapMode === mode ? 'btn-primary' : ''}`}
                aria-pressed={prefs.mapMode === mode}
                onClick={() => onUpdatePrefs({ mapMode: mode })}
              >
                {mode === '3d' ? '3D Delta City' : '2D Schematic'}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="gfx-tier" className="field-label">
            3D Graphics Quality
          </label>
          <select
            id="gfx-tier"
            className="select"
            value={prefs.graphicsTier}
            onChange={(e) => onUpdatePrefs({ graphicsTier: e.target.value as GraphicsTier })}
          >
            <option value="auto">Auto (adapts smoothly to device)</option>
            <option value="low">Low (no shadows, minimal rain)</option>
            <option value="balanced">Balanced (soft shadows &amp; light rain)</option>
            <option value="high">High (crisp lighting, rain &amp; reflections)</option>
          </select>
        </div>

        <div style={{ display: 'grid', gap: 10 }}>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer' }}>
            <span>Reduced motion</span>
            <input
              type="checkbox"
              checked={prefs.reducedMotion}
              onChange={(e) => onUpdatePrefs({ reducedMotion: e.target.checked })}
              style={{ width: 20, height: 20 }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer' }}>
            <span>High contrast borders &amp; patterns</span>
            <input
              type="checkbox"
              checked={prefs.highContrast}
              onChange={(e) => onUpdatePrefs({ highContrast: e.target.checked })}
              style={{ width: 20, height: 20 }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer' }}>
            <span>Enable ambient audio &amp; cues</span>
            <input
              type="checkbox"
              checked={prefs.soundEnabled}
              onChange={(e) => onUpdatePrefs({ soundEnabled: e.target.checked })}
              style={{ width: 20, height: 20 }}
            />
          </label>
        </div>

        {prefs.soundEnabled && (
          <div style={{ display: 'grid', gap: 10, paddingTop: 4 }}>
            <label className="field">
              <span className="field-label">Master volume ({Math.round(prefs.masterVolume * 100)}%)</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={prefs.masterVolume}
                onChange={(e) => onUpdatePrefs({ masterVolume: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span className="field-label">Rain ambience ({Math.round(prefs.ambienceVolume * 100)}%)</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={prefs.ambienceVolume}
                onChange={(e) => onUpdatePrefs({ ambienceVolume: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span className="field-label">Confirmation effects ({Math.round(prefs.effectsVolume * 100)}%)</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={prefs.effectsVolume}
                onChange={(e) => onUpdatePrefs({ effectsVolume: Number(e.target.value) })}
              />
            </label>
          </div>
        )}

        <div className="banner banner-info" style={{ fontSize: '0.8rem' }}>
          <span>
            <strong>Privacy notice:</strong> Only your chosen nickname, avatar, role, and match state are stored on the
            server. Rooms expire automatically after 6 hours of inactivity (1 hour for empty lobbies). No accounts, emails,
            trackers, or ads are used.
          </span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          {hasSession && onClearLocalSession ? (
            <button type="button" className="btn btn-danger btn-sm" onClick={onClearLocalSession}>
              Clear local session
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
