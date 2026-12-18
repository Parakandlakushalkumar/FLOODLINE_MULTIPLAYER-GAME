import {
  Anchor,
  Compass,
  Droplets,
  Eye,
  HeartHandshake,
  Leaf,
  Package,
  Radio,
  Shield,
  SkipForward,
  Sparkles,
  Truck,
  Waves,
  Wrench,
  Zap,
  Building2,
} from 'lucide-react';
import type { ActionType, AvatarId, RoleId } from '@shared/game/constants';

export function BrandLogo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3 16c2.5-2 5-2 7.5 0s5 2 7.5 0l3-2.2" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M3 20c2.5-2 5-2 7.5 0s5 2 7.5 0l3-2.2" stroke="#99f6e4" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M6 12V7.5L12 4l6 3.5V12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 4v8" stroke="#bae6fd" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function ActionIcon({ type, size = 16 }: { type: ActionType; size?: number }) {
  switch (type) {
    case 'inspect':
      return <Eye size={size} aria-hidden="true" />;
    case 'drain':
      return <Droplets size={size} aria-hidden="true" />;
    case 'repair':
      return <Wrench size={size} aria-hidden="true" />;
    case 'deliver':
      return <Truck size={size} aria-hidden="true" />;
    case 'support':
      return <HeartHandshake size={size} aria-hidden="true" />;
    case 'protect':
      return <Shield size={size} aria-hidden="true" />;
    case 'pass':
      return <SkipForward size={size} aria-hidden="true" />;
  }
}

export function RoleIcon({ role, size = 16 }: { role: RoleId; size?: number }) {
  switch (role) {
    case 'surveyor':
      return <Compass size={size} aria-hidden="true" />;
    case 'engineer':
      return <Wrench size={size} aria-hidden="true" />;
    case 'coordinator':
      return <Package size={size} aria-hidden="true" />;
    case 'liaison':
      return <HeartHandshake size={size} aria-hidden="true" />;
  }
}

export function AvatarIcon({ avatar, size = 16 }: { avatar: AvatarId; size?: number }) {
  switch (avatar) {
    case 'compass':
      return <Compass size={size} aria-hidden="true" />;
    case 'anchor':
      return <Anchor size={size} aria-hidden="true" />;
    case 'beacon':
      return <Radio size={size} aria-hidden="true" />;
    case 'wave':
      return <Waves size={size} aria-hidden="true" />;
    case 'shield':
      return <Shield size={size} aria-hidden="true" />;
    case 'tower':
      return <Building2 size={size} aria-hidden="true" />;
    case 'leaf':
      return <Leaf size={size} aria-hidden="true" />;
    case 'spark':
      return <Sparkles size={size} aria-hidden="true" />;
  }
}

export function PowerIcon({ on, size = 14 }: { on: boolean; size?: number }) {
  return <Zap size={size} aria-hidden="true" color={on ? '#fde047' : '#fb7185'} />;
}
