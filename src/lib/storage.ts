import type { AvatarId, RoleId } from '@shared/game/constants';

export interface StoredSession {
  roomCode: string;
  seatId: string;
  token: string;
  nickname: string;
  savedAt: number;
}

export type GraphicsTier = 'auto' | 'low' | 'balanced' | 'high';
export type MapMode = '3d' | 'schematic';

export interface UserPreferences {
  mapMode: MapMode;
  graphicsTier: GraphicsTier;
  reducedMotion: boolean;
  highContrast: boolean;
  soundEnabled: boolean;
  masterVolume: number;
  ambienceVolume: number;
  effectsVolume: number;
  lastNickname: string;
  lastAvatar: AvatarId;
  lastRole: RoleId;
}

const SESSION_KEY = 'floodline.session.v1';
const PREFS_KEY = 'floodline.prefs.v1';

const DEFAULT_PREFS: UserPreferences = {
  mapMode: '3d',
  graphicsTier: 'auto',
  reducedMotion:
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  highContrast: false,
  soundEnabled: false,
  masterVolume: 0.6,
  ambienceVolume: 0.35,
  effectsVolume: 0.7,
  lastNickname: '',
  lastAvatar: 'compass',
  lastRole: 'surveyor',
};

export function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.seatId === 'string' &&
      typeof parsed.token === 'string' &&
      parsed.token.length >= 16
    ) {
      return {
        roomCode: parsed.roomCode.toUpperCase(),
        seatId: parsed.seatId,
        token: parsed.token,
        nickname: typeof parsed.nickname === 'string' ? parsed.nickname : '',
        savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
      return;
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      masterVolume: clampUnit(parsed.masterVolume, DEFAULT_PREFS.masterVolume),
      ambienceVolume: clampUnit(parsed.ambienceVolume, DEFAULT_PREFS.ambienceVolume),
      effectsVolume: clampUnit(parsed.effectsVolume, DEFAULT_PREFS.effectsVolume),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

function clampUnit(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}
