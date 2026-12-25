import type { Platform } from '@droply/contracts';

export function DroplyLogo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="10" fill="#3859D8" />
      <path
        d="M20 9.5C20 9.5 11.5 18.8 11.5 24.2C11.5 28.9 15.3 32.5 20 32.5C24.7 32.5 28.5 28.9 28.5 24.2C28.5 18.8 20 9.5 20 9.5Z"
        fill="white"
        fillOpacity="0.95"
      />
      <path
        d="M17.8 20.5L24.2 24.2L17.8 27.9V20.5Z"
        fill="#4969EA"
      />
    </svg>
  );
}

export function PlatformIcon({
  platform,
  className = 'w-4 h-4'
}: {
  platform: Platform;
  className?: string;
}) {
  if (platform === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
        <circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" />
      </svg>
    );
  }
  if (platform === 'tiktok') {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
        <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 1 1-1.81-2.47V9.79a5.69 5.69 0 1 0 4.9 5.61V9.13a7.33 7.33 0 0 0 4.28 1.38V7.42a4.3 4.3 0 0 1-3.22-1.6Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M21.6 7.2a2.5 2.5 0 0 0-1.76-1.77C18.28 5 12 5 12 5s-6.28 0-7.84.43A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.76 1.77C5.72 19 12 19 12 19s6.28 0 7.84-.43a2.5 2.5 0 0 0 1.76-1.77A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8ZM10 15V9l5.2 3L10 15Z" />
    </svg>
  );
}

export function platformBadgeClasses(platform: Platform): string {
  switch (platform) {
    case 'instagram':
      return 'bg-pink-500/15 text-pink-300 border-pink-500/30';
    case 'tiktok':
      return 'bg-cyan-400/15 text-cyan-200 border-cyan-400/30';
    case 'youtube':
      return 'bg-red-500/15 text-red-300 border-red-500/30';
  }
}
