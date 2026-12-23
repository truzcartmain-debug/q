import { useState } from 'react';
import { AuthUser } from '../types';

interface UserAvatarProps {
  user: Pick<AuthUser, 'name' | 'email' | 'picture'>;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-5 h-5 text-[10px]',
  sm: 'w-7 h-7 text-xs',
  md: 'w-9 h-9 text-sm',
  lg: 'w-14 h-14 text-lg',
};

export function UserAvatar({ user, size = 'sm', className = '' }: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (user.name?.trim()?.[0] || user.email?.[0] || 'U').toUpperCase();
  const showImage = Boolean(user.picture) && !imgFailed;

  if (showImage) {
    return (
      <img
        src={user.picture}
        alt={user.name || 'Profile picture'}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${SIZE_CLASSES[size]} shrink-0 rounded-full object-cover border border-[#E3EAF1] bg-[#E5F4FC] ${className}`}
      />
    );
  }

  return (
    <span
      className={`${SIZE_CLASSES[size]} shrink-0 rounded-full bg-[#1599D6] text-white font-bold flex items-center justify-center select-none ${className}`}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}
