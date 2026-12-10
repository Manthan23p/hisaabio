import { Capacitor } from '@capacitor/core';

/** True when running inside the Android app (Capacitor), false in a browser/PWA. */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

/**
 * Android back button inside the app: go back in app history, or exit on the first screen.
 * Browsers handle Back themselves, so this is a no-op on the web.
 */
export async function setupNativeBackButton(): Promise<void> {
  if (!isNativeApp()) return;
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', ({ canGoBack }) => {
    // Close an open dialog first, like a native sheet.
    const closeBtn = document.querySelector<HTMLButtonElement>('.modal-root:not(.closing) .modal-x');
    if (closeBtn) {
      closeBtn.click();
      return;
    }
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (canGoBack && idx > 0) window.history.back();
    else void App.exitApp();
  });
}
