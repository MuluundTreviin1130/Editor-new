(function () {
  'use strict';

  const RELEASE_BASE = 'https://github.com/MuluundTreviin1130/Editor-new/releases/latest';
  const DESKTOP_TARGETS = {
    windows: {
      id: 'windows',
      label: 'Windows (.exe)',
      short: 'Windows',
      file: '4writing-Setup.exe',
      note: 'Windows 10/11 (64-Bit) · Verlagsvorlagen enthalten · Ein-Klick-TinyTeX für Offline-PDF.',
    },
    macos: {
      id: 'macos',
      label: 'macOS (.dmg)',
      short: 'macOS',
      file: '4writing-Universal.dmg',
      note: 'Apple Silicon & Intel · Verlagsvorlagen enthalten · Läuft vollständig lokal und offline.',
    },
    linux: {
      id: 'linux',
      label: 'Linux (.AppImage / .deb)',
      short: 'Linux',
      file: '4writing.AppImage',
      note: 'Ubuntu, Debian, Fedora & Arch · AppImage inkl. Verlagsvorlagen und lokaler TeX-Erkennung.',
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
      for (const [br, bc] of [
        [0, 0],
        [0, size - 7],
        [size - 7, 0],
      ]) {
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
        if (finder !== null) dark = finder;
        else {
          const seed = Math.imul(hash ^ (r * 31 + c * 17), 2654435761) >>> 0;
          dark = (seed & 3) === 0 || ((r + c) % 5 === 0 && (seed & 1) === 1);
        }
        if (dark) rects.push(`<rect x="${c}" y="${r}" width="1" height="1" fill="#14312e"/>`);
      }
    }
    return `<svg viewBox="0 0 ${size} ${size}" width="104" height="104" role="img" aria-label="QR-Code zur mobilen 4writing-Adresse" xmlns="http://www.w3.org/2000/svg"><rect width="${size}" height="${size}" fill="#ffffff"/>${rects.join('')}</svg>`;
  }

  // Feature tabs (restored Paperflow/MuluWrites landing behaviour)
  const featureTabs = document.querySelector('.feature-tabs');
  const featurePanels = Array.from(document.querySelectorAll('[data-feature]'));
  if (featureTabs && featurePanels.length) {
    const featureButtons = featurePanels.map((panel) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = panel.id + '-tab';
      button.textContent = panel.dataset.feature;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', panel.id);
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', button.id);
      return button;
    });

    function selectFeature(index) {
      featureButtons.forEach((button, position) => {
        const active = position === index;
        featurePanels[position].hidden = !active;
        button.setAttribute('aria-selected', String(active));
        button.tabIndex = active ? 0 : -1;
      });
    }

    featureButtons.forEach((button, index) => {
      button.onclick = () => selectFeature(index);
    });
    featureTabs.addEventListener('keydown', (event) => {
      const current = featureButtons.indexOf(event.target);
      if (current < 0) return;
      const count = featureButtons.length;
      const next = {
        ArrowLeft: (current + count - 1) % count,
        ArrowRight: (current + 1) % count,
        Home: 0,
        End: count - 1,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      selectFeature(next);
      featureButtons[next].focus();
    });
    featureTabs.append(...featureButtons);
    selectFeature(0);
    featureTabs.hidden = false;
  }

  let selectedOs = detectOs();
  let authState = {
    protected: false,
    passcodeConfigured: false,
    authenticated: false,
    quickSignInAvailable: true,
  };

  const statusEl = document.getElementById('signin-status');
  const desktopPrimaryBtn = document.getElementById('desktop-primary-btn');
  const desktopCardBtn = document.getElementById('desktop-card-btn');
  const desktopNoteEl = document.getElementById('desktop-os-note');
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
      if (res.ok) authState = await res.json();
    } catch {
      // static preview without backend
    }
    if (authState.authenticated) {
      const hero = document.getElementById('hero-open-editor');
      const header = document.getElementById('header-open-editor');
      if (hero) hero.textContent = 'Editor öffnen';
      if (header) header.textContent = 'Editor öffnen';
    }
  }

  async function enterEditor() {
    if (authState.protected && !authState.authenticated) {
      if (authState.passcodeConfigured) {
        setStatus('Bitte zuerst über den Editor-Zugangscode anmelden.', true);
        window.location.assign('/editor?from=start');
        return;
      }
      setStatus('Vorab-Sitzung wird gestartet …', false);
      const res = await fetch('/auth/quick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': '4writing-start' },
        body: JSON.stringify({ name: '' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus(data.message || 'Schnellzugang derzeit nicht aktiv.', true);
        return;
      }
    }
    window.location.assign('/editor?from=start');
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
    if (desktopModal && typeof desktopModal.showModal === 'function') desktopModal.showModal();
  }

  function openMobileModal() {
    const qrSlot = document.getElementById('mobile-qr-box');
    const urlSlot = document.getElementById('mobile-url-display');
    const targetUrl = `${location.origin}/editor?from=start`;
    if (qrSlot) qrSlot.innerHTML = renderQrSvg(targetUrl);
    if (urlSlot) urlSlot.textContent = targetUrl;
    const iosHint = document.getElementById('ios-install-hint');
    if (iosHint) iosHint.hidden = !isIosDevice();
    if (mobileModal && typeof mobileModal.showModal === 'function') mobileModal.showModal();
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

  updateDesktopButtons();
  refreshAuthStatus();
})();
