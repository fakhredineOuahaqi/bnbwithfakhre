/**
 * Checks for an updated Service Worker and reloads the current route.
 * Current tab stays intact via URL query params & sessionStorage.
 */
export async function refreshPwaApp(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update().catch(() => {});
        const waiting = reg.waiting;
        if (waiting) {
          await new Promise<void>((resolve) => {
            let done = false;
            const finish = () => {
              if (!done) {
                done = true;
                resolve();
              }
            };
            navigator.serviceWorker.addEventListener('controllerchange', finish, { once: true });
            waiting.postMessage({ type: 'SKIP_WAITING' });
            window.setTimeout(finish, 600);
          });
        }
      }
    }
  } catch {
    // Proceed with standard reload
  }
  window.location.reload();
  return true;
}
