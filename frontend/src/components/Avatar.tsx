import { avatarHue, initials } from '../api/labels';

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const hue = avatarHue(name);
  return (
    <span
      className="avatar"
      title={name}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.38)),
        background: `hsl(${hue} 70% 92%)`,
        color: `hsl(${hue} 55% 30%)`,
      }}
    >
      {initials(name) || '?'}
    </span>
  );
}
