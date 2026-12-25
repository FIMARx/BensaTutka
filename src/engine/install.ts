/** How this phone puts the app on its home screen: with our button, or by hand in the share menu. */
export type InstallKind = 'button' | 'iphone';

export interface InstallAbilities {
  /** The app runs from the home screen already */
  isInstalled: boolean;
  /** The browser has offered to install the app when we ask for it */
  canAsk: boolean;
  userAgent: string;
  touchPoints: number;
}

/** Other browsers than Safari have "Add to Home Screen" since this version of iOS. */
const FIRST_IOS_FOR_ALL = 16.4;

function hasShareMenuStep(userAgent: string, touchPoints: number): boolean {
  // An iPad says that it is a Mac
  if (/Macintosh/.test(userAgent)) return touchPoints > 1 && /Version\/\S+.* Safari\//.test(userAgent);
  const version = userAgent.match(/(?:iPhone|iPad|iPod).* OS (\d+)_(\d+)/);
  // Pages opened inside other apps have no such menu; they do not call themselves Safari
  if (!version || !/ Safari\//.test(userAgent)) return false;
  return /Version\//.test(userAgent) || Number(`${version[1]}.${version[2]}`) >= FIRST_IOS_FOR_ALL;
}

export function installKind(phone: InstallAbilities): InstallKind | null {
  if (phone.isInstalled) return null;
  if (phone.canAsk) return 'button';
  return hasShareMenuStep(phone.userAgent, phone.touchPoints) ? 'iphone' : null;
}
