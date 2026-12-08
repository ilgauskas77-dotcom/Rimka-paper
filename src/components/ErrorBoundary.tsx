import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

const CHUNK_RELOAD_GUARD_KEY = 'rs_chunk_reload_at';

function isChunkLoadError(message: string): boolean {
  return /dynamically imported module|importing a module script failed|chunkloaderror|loading chunk/i.test(
    message
  );
}

export async function clearCachesAndReload(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
    }
  } catch {
    // Proceed to reload
  }
  const url = new URL(window.location.href);
  url.searchParams.set('_v', String(Date.now()));
  window.location.replace(url.toString());
}

export class ErrorBoundary extends React.Component<{children: React.ReactNode}, State> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error.',
    };
  }

  componentDidCatch(error: Error) {
    const msg = error?.message || '';
    if (isChunkLoadError(msg)) {
      const last = Number(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
      if (Date.now() - last > 15000) {
        sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(Date.now()));
        void clearCachesAndReload();
      }
    }
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as {error?: string; operationType?: string};
        if (parsed?.error) {
          friendly = `${parsed.error}${parsed.operationType ? ` (${parsed.operationType})` : ''}`;
        }
      } catch {
        // Plain text message
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
          <div className="w-full max-w-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-6">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Application Error
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 break-words">
              {isChunkLoadError(friendly)
                ? 'A newer version of the app was deployed. Tap Reload to update this tab.'
                : friendly}
            </p>
            <button
              type="button"
              onClick={() => void clearCachesAndReload()}
              className="mt-5 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
