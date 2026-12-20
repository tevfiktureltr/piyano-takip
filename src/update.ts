// Yayında daha yeni bir sürüm var mı diye düzenli aralıklarla bakar.
const EVERY_MS = 5 * 60 * 1000;

export function watchForUpdate(onNew: (version: string) => void) {
  if (!import.meta.env.PROD) return;
  let told = false;
  const check = async () => {
    if (told) return;
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return;
      const { version, build } = (await r.json()) as { version: string; build: string };
      if (build && build !== __APP_BUILD__) {
        told = true;
        onNew(version);
      }
    } catch {
      // Çevrimdışı: sorun değil, sonra yine bakılır.
    }
  };
  void check();
  setInterval(check, EVERY_MS);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void check());
}

export async function reloadToNew() {
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  await reg?.update().catch(() => {});
  location.reload();
}
