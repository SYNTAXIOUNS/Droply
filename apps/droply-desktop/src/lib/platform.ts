import type { RuntimeInfo, RuntimePlatform } from '@droply/contracts';
import { isTauriRuntime } from './db';

function detectOsFromUserAgent(ua: string): RuntimePlatform {
  const lower = ua.toLowerCase();
  if (/iphone|ipad|ipod/.test(lower)) return 'ios';
  if (/android/.test(lower)) return 'android';
  if (/macintosh|mac os x/.test(lower)) {
    // iPadOS Safari sering melaporkan Macintosh dengan touch points > 1
    if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1) return 'ios';
    return 'macos';
  }
  if (/windows/.test(lower)) return 'windows';
  if (/linux/.test(lower)) return 'linux';
  return 'web';
}

export function getRuntimeInfo(): RuntimeInfo {
  const isTauri = isTauriRuntime();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const detectedOs = detectOsFromUserAgent(ua);
  const isMobile = detectedOs === 'android' || detectedOs === 'ios';

  const isStandalonePwa =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true);

  const platform: RuntimePlatform = isTauri ? detectedOs : isMobile ? detectedOs : 'web';

  return {
    platform,
    isNative: isTauri,
    isTauri,
    isMobile,
    isDesktop: !isMobile,
    isWeb: !isTauri,
    isStandalonePwa,
    oauthRedirectMode: isTauri ? 'deep_link' : 'web_callback',
    storageBackend: isTauri ? 'sqlite' : 'browser_storage'
  };
}

export function getRuntimeBadgeLabel(info: RuntimeInfo): string {
  if (info.isTauri) {
    switch (info.platform) {
      case 'windows':
        return 'Windows App';
      case 'macos':
        return 'macOS App';
      case 'android':
        return 'Android App';
      case 'ios':
        return 'iOS App';
      case 'linux':
        return 'Linux App';
      default:
        return 'Native App';
    }
  }
  if (info.isStandalonePwa) {
    return info.isMobile ? 'Mobile PWA' : 'Web App (PWA)';
  }
  if (info.platform === 'ios') return 'Web • iOS';
  if (info.platform === 'android') return 'Web • Android';
  return 'Web Preview';
}
