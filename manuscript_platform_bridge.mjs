// Unified Platform Runtime Bridge for Web, Electron Desktop, and Capacitor Mobile (iOS / Android)

export function detectPlatformRuntime() {
  if (typeof window === 'undefined') {
    return {
      kind: 'node',
      isDesktop: false,
      isMobileNative: false,
      isIos: false,
      isAndroid: false,
      isStandalonePwa: false,
      os: 'unknown',
    };
  }
  const ua = String(navigator.userAgent || '').toLowerCase();
  const isElectron = Boolean(window.fourwritingDesktop?.isElectron) || ua.includes('electron');
  const cap = window.Capacitor;
  const capPlatform = typeof cap?.getPlatform === 'function' ? String(cap.getPlatform()) : '';
  const isMobileNative = Boolean(cap?.isNativePlatform?.() || capPlatform === 'ios' || capPlatform === 'android');
  const isIos = capPlatform === 'ios' || /iphone|ipad|ipod/.test(ua);
  const isAndroid = capPlatform === 'android' || /android/.test(ua);
  const isStandalonePwa =
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;

  let os = 'unknown';
  if (isIos) os = 'ios';
  else if (isAndroid) os = 'android';
  else if (ua.includes('mac')) os = 'macos';
  else if (ua.includes('linux')) os = 'linux';
  else if (ua.includes('win')) os = 'windows';

  let kind = 'web';
  if (isElectron) kind = 'electron';
  else if (isMobileNative && isIos) kind = 'capacitor-ios';
  else if (isMobileNative && isAndroid) kind = 'capacitor-android';
  else if (isStandalonePwa) kind = 'pwa';

  return {
    kind,
    isDesktop: isElectron,
    isMobileNative,
    isIos,
    isAndroid,
    isStandalonePwa,
    os,
  };
}

export function createPwaInstallController() {
  let deferredPrompt = null;
  const listeners = new Set();
  const runtime = detectPlatformRuntime();
  let installed = runtime.isStandalonePwa || runtime.isDesktop || runtime.isMobileNative;

  const notify = () => {
    const state = getState();
    for (const fn of listeners) {
      try {
        fn(state);
      } catch {}
    }
  };

  const getState = () => ({
    canInstall: Boolean(deferredPrompt) && !installed,
    isInstalled: installed,
    isIos: runtime.isIos,
    runtime,
  });

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (ev) => {
      ev.preventDefault();
      deferredPrompt = ev;
      notify();
    });
    window.addEventListener('appinstalled', () => {
      installed = true;
      deferredPrompt = null;
      notify();
    });
  }

  return {
    getState,
    subscribe(fn) {
      listeners.add(fn);
      fn(getState());
      return () => listeners.delete(fn);
    },
    async promptInstall() {
      if (!deferredPrompt) return { outcome: 'unavailable' };
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
      if (choice?.outcome === 'accepted') {
        installed = true;
        deferredPrompt = null;
      }
      notify();
      return choice;
    },
    async registerServiceWorker() {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
      if (runtime.isDesktop || runtime.isMobileNative) return null;
      const host = typeof location !== 'undefined' ? String(location.hostname || '') : '';
      if (/\.run\.app$/i.test(host) || /^ais-(?:dev|pre)-/.test(host)) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
        } catch {
          // ignore
        }
        return null;
      }
      try {
        return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      } catch {
        return null;
      }
    },
  };
}
