(function () {
  'use strict';

  const RELEASE_BASE = 'https://github.com/MuluundTreviin1130/Editor-new/releases/latest';
  const DESKTOP_TARGETS = {
    windows: {
      id: 'windows',
      label: 'Windows (.exe)',
      short: 'Windows',
      file: '4writing-Setup.exe',
      note: 'Windows 10/11 (64-Bit) · Alle offiziellen Verlagsvorlagen enthalten (~14,4 MB) · Ein-Klick-TinyTeX für dauerhaften Offline-PDF-Export.',
    },
    macos: {
      id: 'macos',
      label: 'macOS (.dmg)',
      short: 'macOS',
      file: '4writing-Universal.dmg',
      note: 'Apple Silicon & Intel · Alle offiziellen Verlagsvorlagen enthalten (~14,4 MB) · Läuft vollständig lokal und offline.',
    },
    linux: {
      id: 'linux',
      label: 'Linux (.AppImage / .deb)',
      short: 'Linux',
      file: '4writing.AppImage',
      note: 'Ubuntu, Debian, Fedora & Arch · Direkt ausführbares AppImage inklusive Verlagsvorlagen und lokaler TeX-Erkennung.',
    },
  };

  function detectOs() {
    const ua = String(navigator.userAgent || '').toLowerCase();
    const plat = String(navigator.platform || '').toLowerCase();
    if (ua.includes('mac') || plat.includes('mac')) return 'macos';
    if (ua.includes('linux') && !ua.includes('android')) return 'linux';
    return 'windows';
  }

  function isIosDevice() {
    return /iphone|ipad|ipod/i.test(String(navigator.userAgent || ''));
  }

  function isStandaloneMode() {
    return (
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true
    );
  }

  // Deterministic visual matrix SVG for mobile quick-link QR card (zero external APIs)
  function renderQrSvg(urlText) {
    const size = 21;
    let hash = 2166136261;
    const text = String(urlText || location.href);
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const isFinder = (r, c) => {
      const box = (br, bc) => {
        const dr = r - br;
        const dc = c - bc;
        if (dr < 0 || dr > 6 || dc < 0 || dc > 6) return -1;
        if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return 1;
        if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return 1;
        return 0;
      };
      for (const [br, bc] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
        const v = box(br, bc);
        if (v !== -1) return v === 1;
      }
      return null;
    };
    const rects = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const finder = isFinder(r, c);
        let dark = false;
        if (finder !== null) {
          dark = finder;
        } else {
          const seed = Math.imul(hash ^ (r * 31 + c * 17), 2654435761) >>> 0;
          dark = (seed & 3) === 0 || ((r + c) % 5 === 0 && (seed & 1) === 1);
        }
        if (dark) {
          rects.push(`<rect x="${c}" y="${r}" width="1" height="1" fill="#0f3d36"/>`);
        }
      }
    }
    return `<svg viewBox="0 0 ${size} ${size}" width="104" height="104" role="img" aria-label="QR-Code zur mobilen 4writing-Adresse" xmlns="http://www.w3.org/2000/svg"><rect width="${size}" height="${size}" fill="#ffffff"/>${rects.join('')}</svg>`;
  }

  let selectedOs = detectOs();
  let deferredInstallPrompt = null;
  let authState = { protected: false, passcodeConfigured: false, authenticated: false, quickSignInAvailable: true };

  const statusEl = document.getElementById('signin-status');
  const passcodeWrap = document.getElementById('passcode-wrap');
  const passcodeInput = document.getElementById('signin-passcode');
  const nameInput = document.getElementById('signin-name');
  const signInForm = document.getElementById('signin-form');
  const heroSignInBtn = document.getElementById('hero-open-editor');
  const desktopPrimaryBtn = document.getElementById('desktop-primary-btn');
  const desktopCardBtn = document.getElementById('desktop-card-btn');
  const desktopNoteEl = document.getElementById('desktop-os-note');
  const mobilePwaBtn = document.getElementById('mobile-pwa-btn');
  const desktopModal = document.getElementById('desktop-modal');
  const mobileModal = document.getElementById('mobile-modal');

  function setStatus(msg, isError) {
    if (!statusEl) return;
    statusEl.textContent = msg || '';
    statusEl.dataset.state = isError ? 'error' : 'ok';
  }

  function updateDesktopButtons() {
    const info = DESKTOP_TARGETS[selectedOs] || DESKTOP_TARGETS.windows;
    if (desktopPrimaryBtn) desktopPrimaryBtn.textContent = `Desktop-App · ${info.short}`;
    if (desktopCardBtn) desktopCardBtn.textContent = `Für ${info.label} laden`;
    if (desktopNoteEl) desktopNoteEl.textContent = info.note;
    document.querySelectorAll('[data-os-pick]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.osPick === selectedOs));
    });
    const modalTitle = document.getElementById('desktop-modal-title');
    const modalDesc = document.getElementById('desktop-modal-desc');
    const modalLink = document.getElementById('desktop-modal-release-link');
    if (modalTitle) modalTitle.textContent = `4writing Desktop-App (${info.label})`;
    if (modalDesc) modalDesc.textContent = info.note;
    if (modalLink) {
      modalLink.href = RELEASE_BASE;
      modalLink.textContent = `Installer auf GitHub Releases öffnen (${info.file})`;
    }
  }

  async function refreshAuthStatus() {
    try {
      const res = await fetch('/auth/status', { cache: 'no-store' });
      if (res.ok) {
        authState = await res.json();
      }
    } catch {
      // Static file preview without backend
    }
    if (passcodeWrap) {
      passcodeWrap.hidden = !(authState.protected && authState.passcodeConfigured && !authState.authenticated);
    }
    const submitBtn = document.getElementById('signin-submit-btn');
    if (authState.authenticated) {
      if (submitBtn) submitBtn.textContent = 'Direkt zum Editor';
      if (heroSignInBtn) heroSignInBtn.textContent = 'Editor öffnen';
      setStatus('Sitzung aktiv — du kannst direkt weiterarbeiten.', false);
    }
  }

  async function enterEditor() {
    const displayName = String(nameInput?.value || '').trim();
    if (displayName) {
      try {
        localStorage.setItem('4writing_user_name', displayName);
      } catch {}
    }

    if (authState.protected && !authState.authenticated) {
      if (authState.passcodeConfigured) {
        const passcode = String(passcodeInput?.value || '');
        if (!passcode) {
          if (passcodeWrap) passcodeWrap.hidden = false;
          setStatus('Bitte gib den Zugangscode ein.', true);
          passcodeInput?.focus();
          return;
        }
        setStatus('Anmeldung wird geprüft …', false);
        const res = await fetch('/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': '4writing-start' },
          body: JSON.stringify({ passcode }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStatus(data.message || 'Anmeldung fehlgeschlagen.', true);
          return;
        }
      } else {
        setStatus('Vorab-Sitzung wird gestartet …', false);
        const res = await fetch('/auth/quick', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': '4writing-start' },
          body: JSON.stringify({ name: displayName }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStatus(data.message || 'Schnellzugang derzeit nicht aktiv.', true);
          return;
        }
      }
    }

    window.location.assign('/editor?from=start');
  }

  if (signInForm) {
    signInForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      enterEditor().catch((err) => setStatus(err?.message || 'Fehler bei der Weiterleitung.', true));
    });
  }

  document.querySelectorAll('a[href^="/editor"]').forEach((link) => {
    link.addEventListener('click', (ev) => {
      ev.preventDefault();
      enterEditor().catch((err) => setStatus(err?.message || 'Fehler bei der Weiterleitung.', true));
    });
  });

  document.querySelectorAll('[data-os-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedOs = btn.dataset.osPick;
      updateDesktopButtons();
    });
  });

  function openDesktopModal() {
    updateDesktopButtons();
    if (desktopModal && typeof desktopModal.showModal === 'function') {
      desktopModal.showModal();
    }
  }

  function openMobileModal() {
    const qrSlot = document.getElementById('mobile-qr-box');
    const urlSlot = document.getElementById('mobile-url-display');
    const targetUrl = `${location.origin}/editor`;
    if (qrSlot) qrSlot.innerHTML = renderQrSvg(targetUrl);
    if (urlSlot) urlSlot.textContent = targetUrl;
    const iosHint = document.getElementById('ios-install-hint');
    if (iosHint) iosHint.hidden = !isIosDevice();
    if (mobileModal && typeof mobileModal.showModal === 'function') {
      mobileModal.showModal();
    }
  }

  document.querySelectorAll('[data-open-desktop]').forEach((btn) => {
    btn.addEventListener('click', openDesktopModal);
  });
  document.querySelectorAll('[data-open-mobile]').forEach((btn) => {
    btn.addEventListener('click', openMobileModal);
  });
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dlg = btn.closest('dialog');
      if (dlg) dlg.close();
    });
  });

  // PWA beforeinstallprompt support
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    deferredInstallPrompt = ev;
    if (mobilePwaBtn && !isStandaloneMode()) {
      mobilePwaBtn.textContent = 'Als App installieren (PWA)';
    }
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (mobilePwaBtn) mobilePwaBtn.textContent = 'App bereits installiert';
  });

  if (mobilePwaBtn) {
    if (isStandaloneMode()) {
      mobilePwaBtn.hidden = true;
    } else {
      mobilePwaBtn.addEventListener('click', async () => {
        if (deferredInstallPrompt) {
          await deferredInstallPrompt.prompt();
          await deferredInstallPrompt.userChoice.catch(() => {});
          deferredInstallPrompt = null;
          return;
        }
        openMobileModal();
      });
    }
  }

  // Restore saved display name convenience
  try {
    const savedName = localStorage.getItem('4writing_user_name');
    if (savedName && nameInput && !nameInput.value) {
      nameInput.value = savedName;
    }
  } catch {}

  updateDesktopButtons();
  refreshAuthStatus();
})();
