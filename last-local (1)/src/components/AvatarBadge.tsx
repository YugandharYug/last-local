import { AVATAR_OPTIONS, OUTFIT_OPTIONS } from '../../shared/gameTypes';

interface AvatarBadgeProps {
  avatarId: string;
  outfitId?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function AvatarBadge({ avatarId, outfitId, size = 'md', className = '' }: AvatarBadgeProps) {
  const avatar = AVATAR_OPTIONS.find((a) => a.id === avatarId) ?? AVATAR_OPTIONS[0];
  const outfit = OUTFIT_OPTIONS.find((o) => o.id === outfitId);

  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-[11px]'
      : size === 'lg'
      ? 'w-14 h-14 text-base'
      : 'w-10 h-10 text-xs';

  return (
    <div
      className={`relative inline-flex items-center justify-center rounded-md font-display font-semibold tracking-wider text-[#F3F4F6] shrink-0 select-none ${dims} ${className}`}
      style={{
        backgroundColor: avatar.color,
        boxShadow: `inset 0 0 0 1.5px ${avatar.ring}`,
      }}
      title={`${avatar.label}${outfit ? ` · ${outfit.label}` : ''}`}
      aria-hidden="true"
    >
      <span>{avatar.initials}</span>
      {outfit && (
        <span
          className="absolute bottom-0 inset-x-0 h-1 rounded-b-md"
          style={{ backgroundColor: outfit.accent }}
        />
      )}
    </div>
  );
}
