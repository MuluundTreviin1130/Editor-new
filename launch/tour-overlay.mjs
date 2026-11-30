function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(label, className, run) {
  const node = element('button', className, label);
  node.type = 'button';
  node.addEventListener('click', run);
  return node;
}

export function installTour({ trigger, steps, prepare, restore }) {
  const link = element('link');
  link.rel = 'stylesheet';
  link.href = new URL('./tour.css', import.meta.url).href;
  const stylesReady = new Promise(resolve => {
    link.onload = link.onerror = resolve;
  });
  document.head.append(link);

  const layer = element('dialog');
  layer.id = 'manuscript-tour';
  layer.setAttribute('aria-label', 'Tour durch den Manuskripteditor');
  const ring = element('div', 'tour-ring');
  ring.setAttribute('aria-hidden', 'true');
  const card = element('div', 'tour-card');
  const head = element('div', 'tour-head');
  const step = element('span', 'tour-count');
  const close = button('×', 'tour-close', stop);
  close.setAttribute('aria-label', 'Tour schließen');
  head.append(step, close);
  const chapters = element('select', 'tour-chapters');
  chapters.setAttribute('aria-label', 'Tourkapitel');
  const caption = element('div');
  caption.setAttribute('aria-live', 'polite');
  caption.setAttribute('aria-atomic', 'true');
  const heading = element('h2');
  const copy = element('p');
  caption.append(heading, copy);
  const actions = element('div', 'tour-actions');
  const back = button('Zurück', 'tour-back', () => go(index - 1));
  const next = button('Weiter', 'tour-next', () => go(index + 1));
  actions.append(back, next);
  card.append(head, chapters, caption, actions);
  layer.append(ring, card);
  document.body.append(layer);

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let available = [];
  let index = 0;
  let target = null;
  let frame = 0;
  let initialFocus;
  let ribbonScroll = 0;
  let pending = false;

  // Locate the card in the same coordinate system as the native modal. This also
  // tracks the ribbon's horizontal scroll while it pans to an offscreen control.
  function place() {
    frame = 0;
    if (!target || !layer.open) return;
    const box = target.getBoundingClientRect();
    const viewport = layer.getBoundingClientRect();
    const pad = 10, margin = 12, gap = 14;
    const left = Math.max(2, box.left - viewport.left - pad);
    const top = Math.max(2, box.top - viewport.top - pad);
    const right = Math.min(viewport.width - 2, box.right - viewport.left + pad);
    const bottom = Math.min(viewport.height - 2, box.bottom - viewport.top + pad);
    Object.assign(ring.style, {
      left: left + 'px', top: top + 'px',
      width: Math.max(0, right - left) + 'px', height: Math.max(0, bottom - top) + 'px',
    });
    const cardLeft = Math.min(viewport.width - card.offsetWidth - margin,
      Math.max(margin, (left + right - card.offsetWidth) / 2));
    const below = bottom + gap;
    const above = top - gap - card.offsetHeight;
    let cardTop = below;
    if (below + card.offsetHeight > viewport.height - margin) {
      cardTop = above >= margin ? above : viewport.height - card.offsetHeight - margin;
    }
    card.style.left = Math.max(0, cardLeft) + 'px';
    card.style.top = Math.max(margin, cardTop) + 'px';
  }

  function requestPlace() {
    if (!frame) frame = requestAnimationFrame(place);
  }
  const observer = new ResizeObserver(requestPlace);

  function go(position) {
    if (position < 0) return;
    if (position >= available.length) { stop(); return; }
    target?.classList.remove('tour-target', 'tour-small-target');
    if (target) observer.unobserve(target);
    index = position;
    const current = available[index];
    prepare(current);
    target = document.querySelector(current.selector);
    target.classList.add('tour-target');
    target.classList.toggle('tour-small-target', target.getBoundingClientRect().width < 170 && target.getBoundingClientRect().height < 80);
    target.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    step.textContent = (index + 1) + ' / ' + available.length;
    chapters.value = current.chapter;
    heading.textContent = current.title;
    copy.textContent = current.copy;
    back.disabled = index === 0;
    next.textContent = index === available.length - 1 ? 'Fertig' : 'Weiter';
    observer.observe(target);
    place();
    if (!reducedMotion.matches && target.classList.contains('tour-small-target')) {
      target.animate([{ scale: '1' }, { scale: '1.14' }], { duration: 230, easing: 'ease-out' });
    }
  }

  async function start() {
    if (layer.open || pending) return;
    pending = true;
    await stylesReady;
    if (!pending) return;
    pending = false;
    initialFocus = document.activeElement;
    const ribbon = document.getElementById('ribbon');
    ribbonScroll = ribbon?.scrollLeft ?? 0;
    // An installation can omit or disable individual tools. Only count stops
    // that can actually be seen after opening their tab.
    available = steps.filter(stop => {
      const node = document.querySelector(stop.selector);
      if (!node) return false;
      prepare(stop);
      return node.getClientRects().length && getComputedStyle(node).visibility === 'visible';
    });
    chapters.replaceChildren(...Array.from(new Set(available.map(stop => stop.chapter)),
      name => new Option(name, name)));
    if (!available.length) {
      restore();
      return;
    }
    layer.showModal();
    window.addEventListener('resize', requestPlace);
    document.addEventListener('scroll', requestPlace, true);
    observer.observe(card);
    go(0);
    next.focus({ preventScroll: true });
  }

  function stop() {
    pending = false;
    if (!layer.open) return;
    layer.close();
    observer.disconnect();
    window.removeEventListener('resize', requestPlace);
    document.removeEventListener('scroll', requestPlace, true);
    cancelAnimationFrame(frame);
    frame = 0;
    target?.classList.remove('tour-target', 'tour-small-target');
    target = null;
    restore();
    document.getElementById('ribbon')?.scrollTo({ left: ribbonScroll, behavior: 'instant' });
    const focus = initialFocus instanceof HTMLElement && initialFocus !== document.body && initialFocus.isConnected
      ? initialFocus : trigger;
    focus.focus({ preventScroll: true });
  }

  layer.addEventListener('cancel', event => { event.preventDefault(); stop(); });
  chapters.addEventListener('change', () => go(available.findIndex(stop => stop.chapter === chapters.value)));
  layer.addEventListener('click', event => { if (event.target === layer || event.target === ring) stop(); });
  layer.addEventListener('keydown', event => {
    if (event.target !== chapters && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      event.preventDefault();
      go(index + (event.key === 'ArrowRight' ? 1 : -1));
    }
  });
  trigger.addEventListener('click', start);
  return { start, stop, destroy() {
    stop();
    trigger.removeEventListener('click', start);
    layer.remove();
    link.remove();
  } };
}
