import {useCallback, useEffect, useRef, useState} from 'react';
import {APP_VERSION} from '../version';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as {standalone?: boolean}).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const {outcome} = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number(n) || 0);
  const pb = b.split('.').map((n) => Number(n) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

async function checkServerVersionAndBundle(): Promise<{
  hasUpdate: boolean;
  latestVersion: string | null;
}> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {hasUpdate: false, latestVersion: null};
  }
  if (!navigator.onLine) {
    return {hasUpdate: false, latestVersion: null};
  }

  let latestVersion: string | null = null;
  let versionChanged = false;

  try {
    const vRes = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'reload',
      headers: {'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache'},
    });
    if (vRes.ok) {
      const data = (await vRes.json()) as {version?: string};
      if (data?.version) {
        latestVersion = data.version;
        if (compareSemver(data.version, APP_VERSION) > 0) {
          versionChanged = true;
        }
      }
    }
  } catch {
    // Fall back to bundle hash comparison
  }

  if (versionChanged) {
    return {hasUpdate: true, latestVersion};
  }

  const currentScript = Array.from(document.querySelectorAll('script[type="module"][src]'))
    .map((el) => el.getAttribute('src') || '')
    .find((src) => /\/assets\/index-[^/]+\.js/.test(src));
  const currentCss = Array.from(document.querySelectorAll('link[rel="stylesheet"][href]'))
    .map((el) => el.getAttribute('href') || '')
    .find((href) => /\/assets\/index-[^/]+\.css/.test(href));

  if (currentScript || currentCss) {
    const currentJsMatch = currentScript?.match(/\/assets\/index-[^/"']+\.js/) ?? null;
    const currentCssMatch = currentCss?.match(/\/assets\/index-[^/"']+\.css/) ?? null;
    try {
      const res = await fetch(`/?t=${Date.now()}`, {
        cache: 'reload',
        headers: {'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache'},
      });
      if (res.ok) {
        const html = await res.text();
        const serverJsMatch = html.match(/\/assets\/index-[^/"']+\.js/);
        const serverCssMatch = html.match(/\/assets\/index-[^/"']+\.css/);
        if (
          (currentJsMatch && serverJsMatch && serverJsMatch[0] !== currentJsMatch[0]) ||
          (currentCssMatch && serverCssMatch && serverCssMatch[0] !== currentCssMatch[0])
        ) {
          return {hasUpdate: true, latestVersion};
        }
      }
    } catch {
      // Ignore transient network errors
    }
  }

  return {hasUpdate: false, latestVersion};
}

export type UpdateCheckResult = 'idle' | 'latest' | 'update' | 'updated';

export function useAppAutoUpdate() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [lastCheckResult, setLastCheckResult] = useState<UpdateCheckResult>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('_updated') === '1') return 'updated';
    }
    return 'idle';
  });
  const reloadingRef = useRef(false);

  // Clean temporary cache-bust/update query params after reload & manage SW registration
  useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      const url = new URL(window.location.href);
      let cleaned = false;
      for (const param of ['_v', '_updated', '_tab', '_subtab']) {
        if (url.searchParams.has(param)) {
          url.searchParams.delete(param);
          cleaned = true;
        }
      }
      if (cleaned) {
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // Ignore history errors
    }

    if ('serviceWorker' in navigator) {
      if (import.meta.env.PROD) {
        navigator.serviceWorker
          .register('/sw.js', {updateViaCache: 'none'})
          .catch(() => {
            // Ignore transient SW registration failures
          });
      } else {
        // Ensure any previously registered production SW never interferes with dev preview
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister().catch(() => false))))
          .catch(() => undefined);
      }
    }
  }, []);

  const applyUpdate = useCallback(async (returnTab?: string, returnSubTab?: string) => {
    if (reloadingRef.current) return;
    reloadingRef.current = true;
    setApplying(true);
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) {
          if (reg.waiting) {
            try {
              reg.waiting.postMessage({type: 'SKIP_WAITING'});
            } catch {
              // Ignore postMessage failure
            }
          }
        }
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
      }
      // Force Safari HTTP disk cache to refresh root & index.html from origin before navigating
      await Promise.all([
        fetch('/', {cache: 'reload'}).catch(() => undefined),
        fetch('/index.html', {cache: 'reload'}).catch(() => undefined),
        fetch('/version.json', {cache: 'reload'}).catch(() => undefined),
      ]);
      await new Promise((r) => setTimeout(r, 140));
    } catch {
      // Proceed to reload even if cache cleanup throws
    }
    const url = new URL(window.location.href);
    url.searchParams.set('_v', String(Date.now()));
    url.searchParams.set('_updated', '1');
    if (returnTab) {
      url.searchParams.set('_tab', returnTab);
    }
    if (returnSubTab) {
      url.searchParams.set('_subtab', returnSubTab);
    }
    window.location.replace(url.toString());
  }, []);

  const checkForUpdates = useCallback(async () => {
    if (checking || reloadingRef.current) return;
    setChecking(true);
    try {
      let foundUpdate = false;

      if (import.meta.env.PROD && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update().catch(() => undefined);
          // Only treat a genuinely waiting replacement worker (when an active worker already exists)
          // as a pending SW update; never flag initial SW installation (!reg.active) after a reload.
          if (reg.active && reg.waiting && reg.waiting !== reg.active) {
            foundUpdate = true;
          }
        }
      }

      const serverCheck = await checkServerVersionAndBundle();
      if (serverCheck.latestVersion) {
        setLatestVersion(serverCheck.latestVersion);
      }
      if (serverCheck.hasUpdate) {
        foundUpdate = true;
      }

      if (foundUpdate) {
        setNeedRefresh(true);
        setLastCheckResult('update');
      } else {
        setNeedRefresh(false);
        setLastCheckResult('latest');
      }
    } catch {
      setLastCheckResult('latest');
    } finally {
      setChecking(false);
    }
  }, [checking]);

  return {
    needRefresh,
    checking,
    applying,
    latestVersion,
    lastCheckResult,
    applyUpdate,
    checkForUpdates,
  };
}
