const featureTabs = document.querySelector('.feature-tabs');
const featurePanels = Array.from(document.querySelectorAll('[data-feature]'));
const featureButtons = featurePanels.map((panel, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = panel.id + '-tab';
  button.textContent = panel.dataset.feature;
  button.setAttribute('role', 'tab');
  button.setAttribute('aria-controls', panel.id);
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', button.id);
  button.onclick = () => selectFeature(index);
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

if (featureTabs && featureButtons.length) {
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

const $ = (selector) => document.querySelector(selector);

try {
  const video = '/starting-page/demo/muluwrites-tour.webm';
  const response = await fetch('/starting-page/demo/review.json');
  const review = response.ok ? await response.json() : null;
  const chapters = Array.isArray(review?.walkthrough)
    ? review.walkthrough.filter(
        (chapter) =>
          typeof chapter.title === 'string' &&
          typeof chapter.summary === 'string' &&
          Number.isFinite(chapter.start) &&
          Number.isFinite(chapter.end) &&
          chapter.end > chapter.start &&
          chapter.start >= 0,
      )
    : [];
  if (chapters.length && (await fetch(video, { method: 'HEAD' })).ok) {
    const section = $('#video-info');
    const player = section.querySelector('video');
    let active = 0;
    let stopAt = null;
    const buttons = chapters.map((chapter, position) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = chapter.title;
      button.onclick = () => playChapter(position);
      return button;
    });
    function playChapter(position) {
      active = position;
      paintChapter();
      const { start, end } = chapters[position];
      stopAt = end;
      player.currentTime = start;
      player.play().catch(() => {});
    }

    for (const link of document.querySelectorAll('[data-tour-chapter]')) {
      const position = chapters.findIndex((chapter) => chapter.title === link.dataset.tourChapter);
      if (position === -1) continue;
      link.addEventListener('click', (event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        playChapter(position);
      });
    }

    function paintChapter() {
      for (const [position, button] of buttons.entries()) {
        button.setAttribute('aria-pressed', String(position === active));
      }
      $('#chapter-summary').textContent = chapters[active].summary;
    }
    player.addEventListener('timeupdate', () => {
      if (player.seeking) return;
      if (stopAt !== null) {
        if (player.currentTime >= stopAt) {
          stopAt = null;
          player.pause();
        }
        return;
      }
      const position = chapters.findLastIndex((chapter) => chapter.start <= player.currentTime + 0.05);
      if (position >= 0 && position !== active) {
        active = position;
        paintChapter();
      }
    });
    $('#video-chapters').append(...buttons);
    paintChapter();
    player.addEventListener(
      'loadedmetadata',
      () => {
        if (player.currentTime === 0) player.currentTime = chapters[0].start;
      },
      { once: true },
    );
    player.src = video;
    section.hidden = false;
    $('#video-intro').hidden = false;
    if (location.hash === '#video-info' || location.hash === '#workflow') {
      section.scrollIntoView();
    }
  }
} catch {}

const RELEASE_BASE = 'https://github.com/MuluundTreviin1130/Editor-new/releases/latest';
const DESKTOP_TARGETS = {
  windows: {
    id: 'windows',
    label: 'Windows (.exe)',
    short: 'Windows',
    note: 'Windows 10/11 (64-Bit) · Verlagsvorlagen enthalten · Ein-Klick-TinyTeX für Offline-PDF.',
  },
  macos: {
    id: 'macos',
    label: 'macOS (.dmg)',
    short: 'macOS',
    note: 'Apple Silicon & Intel · Verlagsvorlagen enthalten · Läuft vollständig lokal und offline.',
  },
  linux: {
    id: 'linux',
    label: 'Linux (.AppImage / .deb)',
    short: 'Linux',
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
  return `<svg viewBox="0 0 ${size} ${size}" width="104" height="104" role="img" aria-label="QR-Code zur mobilen Paperflow-Adresse" xmlns="http://www.w3.org/2000/svg"><rect width="${size}" height="${size}" fill="#ffffff"/>${rects.join('')}</svg>`;
}

const desktopModal = document.querySelector('#desktop-modal');
const mobileModal = document.querySelector('#mobile-modal');
const desktopDesc = document.querySelector('#desktop-modal-desc');
const desktopLink = document.querySelector('#desktop-modal-release-link');
const mobileUrl = document.querySelector('#mobile-url-display');
const mobileQr = document.querySelector('#mobile-qr-box');
const iosHint = document.querySelector('#ios-install-hint');
let selectedOs = detectOs();

function paintDesktopOs(osId) {
  selectedOs = DESKTOP_TARGETS[osId] ? osId : 'windows';
  const target = DESKTOP_TARGETS[selectedOs];
  desktopDesc.textContent = target.note;
  desktopLink.href = RELEASE_BASE;
  desktopLink.textContent = `${target.short}-Installer laden`;
  document.querySelectorAll('[data-os-pick]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.osPick === selectedOs));
  });
}

function openDesktop() {
  paintDesktopOs(selectedOs);
  desktopModal?.showModal();
}

function openMobile() {
  const url = `${location.origin}/editor?from=start`;
  if (mobileUrl) mobileUrl.textContent = url;
  if (mobileQr) mobileQr.innerHTML = renderQrSvg(url);
  if (iosHint) iosHint.hidden = !isIosDevice();
  mobileModal?.showModal();
}

paintDesktopOs(selectedOs);
document.querySelectorAll('[data-open-desktop]').forEach((el) => {
  el.addEventListener('click', openDesktop);
});
document.querySelectorAll('[data-open-mobile]').forEach((el) => {
  el.addEventListener('click', openMobile);
});
document.querySelectorAll('[data-os-pick]').forEach((btn) => {
  btn.addEventListener('click', () => paintDesktopOs(btn.dataset.osPick));
});
document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    btn.closest('dialog')?.close();
  });
});
