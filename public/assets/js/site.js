/**
 * Site behaviour. Each class encapsulates one concern behind private (#)
 * fields; markup opts in with data-component="name" and the registry at the
 * bottom mounts the matching class. The warehouse simulation lives in
 * warehouse.js and is only loaded on pages that contain it.
 */

/**
 * Abstract base for progressive enhancements of server-rendered markup.
 *
 * A component wraps one existing root element. Listeners registered through
 * listen() share an AbortController, so destroy() detaches all of them.
 */
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Component {
  #root;
  #lifetime = new AbortController();

  /** @param {HTMLElement} root */
  constructor(root) {
    if (new.target === Component) {
      throw new TypeError('Component is abstract; extend it instead.');
    }

    this.#root = root;
  }

  /** @returns {HTMLElement} */
  get root() {
    return this.#root;
  }

  /** Signal that aborts when the component is destroyed. */
  get signal() {
    return this.#lifetime.signal;
  }

  /** Adds an event listener that is removed automatically on destroy(). */
  listen(target, type, handler, options = {}) {
    target.addEventListener(type, handler, { ...options, signal: this.signal });
  }

  destroy() {
    this.#lifetime.abort();
  }
}

/**
 * UI sounds, synthesised with Web Audio (no audio files). Following Apple's
 * audio-haptic rules, only meaningful moments make a sound, each one plays on
 * the same frame as its visual change, and all are quiet and dry.
 * The audio context starts on first use, since browsers require a gesture.
 */
class SoundEngine {
  /** Each sound: its length in seconds and its waveform at time t. */
  static #SOUNDS = {
    // A damped tap with a little contact noise: a physical switch.
    toggle: {
      seconds: 0.026,
      wave: (t, noise) => 0.018 * Math.sin(2 * Math.PI * 690 * t) * Math.exp(-310 * t) + 0.01 * noise * Math.exp(-570 * t),
    },
    // Higher, shorter and quieter: a picker-wheel detent.
    tick: {
      seconds: 0.014,
      wave: (t) => 0.012 * Math.sin(2 * Math.PI * 1500 * t) * Math.exp(-520 * t),
    },
    // Two soft rising notes: done.
    confirm: {
      seconds: 0.16,
      wave: (t) => {
        const note = t < 0.07 ? 0 : 1;
        const local = t - note * 0.07;
        const swell = Math.min(1, local / 0.004) * Math.exp(-38 * local);
        return 0.016 * swell * Math.sin(2 * Math.PI * [880, 1320][note] * t);
      },
    },
  };

  // Android pairs a short buzz with each sound; iOS Safari has no vibration API.
  static #HAPTICS = { toggle: 10, tick: 4, confirm: [8, 60, 12] };

  #context = null;
  #buffers = new Map();

  /**
   * @param {'toggle' | 'tick' | 'confirm'} name
   * @param {number} [pitch] playback rate; above 1 is higher
   */
  play(name, pitch = 1) {
    try {
      this.#context ??= new AudioContext({ latencyHint: 'interactive' });
      if (this.#context.state !== 'running') {
        this.#context.resume().catch(() => {});
      }

      if (!this.#buffers.has(name)) {
        this.#buffers.set(name, SoundEngine.#render(this.#context, SoundEngine.#SOUNDS[name]));
      }

      const source = this.#context.createBufferSource();
      source.buffer = this.#buffers.get(name);
      // A touch of random pitch so repeats sound physical, not looped.
      source.playbackRate.value = pitch * (0.98 + Math.random() * 0.04);
      source.connect(this.#context.destination);
      source.start();

      if (matchMedia('(pointer: coarse)').matches) {
        navigator.vibrate?.(SoundEngine.#HAPTICS[name]);
      }
    } catch {
      // Sound is a nicety; skip it when the browser blocks or lacks Web Audio.
    }
  }

  static #render(context, { seconds, wave }) {
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.ceil(rate * seconds), rate);
    const samples = buffer.getChannelData(0);
    let noise = 0;

    for (let i = 0; i < samples.length; i++) {
      const t = i / rate;
      noise += 0.32 * (Math.random() * 2 - 1 - noise);
      // A 0.4ms fade-in, so no sound starts with a pop.
      samples[i] = Math.min(1, t / 0.0004) * wave(t, noise);
    }
    return buffer;
  }
}

/**
 * Owns the light ("Silkscreen") / dark ("Soldermask") theme: persistence, the
 * <html class="dark"> switch, and the circular view-transition wipe.
 * Dispatches a "change" event with the new mode in event.detail.
 */
class ThemeManager extends EventTarget {
  static #STORAGE_KEY = 'sheelendra-theme';
  static #THEME_COLORS = { dark: '#0A110D', light: '#F3EFE4' };

  #mode = document.documentElement.classList.contains('dark') ? 'dark' : 'light';

  /** @returns {'dark' | 'light'} */
  get mode() {
    return this.#mode;
  }

  /**
   * With an origin, the new theme wipes out from that point. Without one
   * (keyboard) or under reduced motion, the themes cross-fade briefly so the
   * page never jumps between light and dark in a single frame.
   *
   * @param {{ x: number, y: number }} [origin] viewport point the wipe grows from
   */
  toggle(origin) {
    const next = this.#mode === 'dark' ? 'light' : 'dark';

    if (!document.startViewTransition) {
      this.#commit(next);
      return;
    }

    const wipe = Boolean(origin) && !reducedMotion();
    const transition = document.startViewTransition({
      update: () => this.#commit(next),
      types: [wipe ? 'theme' : 'theme-fade'],
    });

    if (wipe) {
      transition.ready.then(() => this.#animateWipe(origin)).catch(() => {});
    }
  }

  #animateWipe({ x, y }) {
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      {
        duration: 400,
        easing: getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim(),
        pseudoElement: '::view-transition-new(root)',
      },
    );
  }

  #commit(mode) {
    this.#mode = mode;
    document.documentElement.classList.toggle('dark', mode === 'dark');
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', ThemeManager.#THEME_COLORS[mode]);

    try {
      localStorage.setItem(ThemeManager.#STORAGE_KEY, mode);
    } catch {
      // Storage can be blocked in private modes; the theme still applies.
    }

    this.dispatchEvent(new CustomEvent('change', { detail: mode }));
  }
}

/**
 * Header button that flips the theme. Icon and label swap in CSS
 * (.only-dark / .only-light); this class keeps the accessible name in sync.
 */
class ThemeToggle extends Component {
  #theme;

  /**
   * @param {HTMLButtonElement} root
   * @param {ThemeManager} theme
   */
  constructor(root, theme) {
    super(root);
    this.#theme = theme;

    // event.detail is 0 for Enter/Space: keyboard switches skip the wipe.
    this.listen(root, 'click', (event) => (event.detail ? this.#wipeFromButton() : theme.toggle()));
    this.listen(theme, 'change', () => this.#syncLabel());
    this.#syncLabel();
  }

  #wipeFromButton() {
    const box = this.root.getBoundingClientRect();
    this.#theme.toggle({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }

  #syncLabel() {
    const next = this.#theme.mode === 'dark' ? 'light' : 'dark';
    this.root.setAttribute('aria-label', `Switch to ${next} theme`);
  }
}

/**
 * "Back to Projects"-style link. When the previous history entry is the page
 * it points to, it goes back in history instead, so the list returns at the
 * scroll position the visitor left. Otherwise it stays a normal link.
 */
class BackLink extends Component {
  /** @param {HTMLAnchorElement} root */
  constructor(root) {
    super(root);

    this.listen(root, 'click', (event) => {
      const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
      if (!modified && this.#cameFromTarget()) {
        event.preventDefault();
        history.back();
      }
    });
  }

  #cameFromTarget() {
    const target = new URL(this.root.href).pathname;

    // Navigation API: the actual previous entry in this tab's history.
    if (window.navigation?.currentEntry) {
      const previous = navigation.entries()[navigation.currentEntry.index - 1];
      return Boolean(previous) && new URL(previous.url).pathname === target;
    }

    // Fallback (Safari before 26, Firefox): same-origin referrer in this tab.
    if (!document.referrer || history.length < 2) {
      return false;
    }
    const from = new URL(document.referrer);
    return from.origin === location.origin && from.pathname === target;
  }
}

/**
 * Enhances a plain mailto: link. In HTML alone it opens the mail client;
 * with clipboard access it copies the address instead and shows a check icon
 * for two seconds. If copying fails it falls back to the mailto: link.
 */
class CopyEmailButton extends Component {
  static #RESET_MS = 2000;

  #email;
  #idleLabel;
  #sound;
  #resetTimer = 0;

  /**
   * @param {HTMLAnchorElement} root
   * @param {SoundEngine} sound
   */
  constructor(root, sound) {
    super(root);
    this.#sound = sound;

    if (!navigator.clipboard) {
      return;
    }

    this.#email = new URL(root.href).pathname;
    this.#idleLabel = `Copy email ${this.#email}`;
    root.setAttribute('aria-label', this.#idleLabel);

    this.listen(root, 'click', (event) => {
      event.preventDefault();
      this.#copy();
    });
  }

  async #copy() {
    try {
      await navigator.clipboard.writeText(this.#email);
    } catch {
      location.href = this.root.href;
      return;
    }

    this.#setCopied(true);
    this.#sound.play('confirm');
    clearTimeout(this.#resetTimer);
    this.#resetTimer = setTimeout(() => this.#setCopied(false), CopyEmailButton.#RESET_MS);
  }

  #setCopied(copied) {
    const label = copied ? 'Email copied' : this.#idleLabel;
    this.root.toggleAttribute('data-copied', copied);
    this.root.setAttribute('aria-label', label);
    this.root.title = copied ? label : this.#email;
  }

  destroy() {
    clearTimeout(this.#resetTimer);
    super.destroy();
  }
}

/**
 * Project category filter. CSS does the filtering and anchors the gold pad to
 * the checked tab; this slides the pad between tabs, since not every browser
 * animates an anchor change. Keyboard moves and reduced motion stay instant.
 */
class FilterTabs extends Component {
  #current;
  /** @type {Animation | undefined} */
  #slide;

  /** @param {HTMLFieldSetElement} root */
  constructor(root) {
    super(root);
    this.#current = root.querySelector(':checked')?.closest('.filter-tab');
    this.listen(root, 'change', (event) => this.#select(event.target));
    this.listen(root, 'click', (event) => this.#morph(event));
  }

  /**
   * A pointer click on a tab runs the change in a view transition: rows that
   * stay slide to their new places, the rest fade. Keyboard selection
   * (detail 0), reduced motion and browsers without view transitions change
   * instantly, as before.
   */
  #morph(event) {
    const tab = event.target.closest('.filter-tab');
    const input = tab?.querySelector('input');
    // The radio is already checked when its click runs, so compare tabs.
    if (
      !input ||
      tab === this.#current ||
      event.detail === 0 ||
      !document.startViewTransition ||
      reducedMotion()
    ) {
      return;
    }

    // Undo the browser's own check; it happens once, inside the transition.
    event.preventDefault();
    const rows = [...this.root.closest('.projects-page').querySelectorAll('.entry-row')];
    // The footer moves with the list's new height instead of cross-fading.
    const footer = document.querySelector('.site-footer');
    rows.forEach((row, i) => (row.style.viewTransitionName = `filter-row-${i}`));
    this.root.style.viewTransitionName = 'filter-tabs';
    if (footer) footer.style.viewTransitionName = 'filter-footer';

    const transition = document.startViewTransition({
      update: () => {
        input.checked = true;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      },
      types: ['filter'],
    });

    transition.finished.finally(() => {
      rows.forEach((row) => (row.style.viewTransitionName = ''));
      this.root.style.viewTransitionName = '';
      if (footer) footer.style.viewTransitionName = '';
    });
  }

  #select(input) {
    // From now on, filtered rows use the quick filter fade (see style.css).
    this.root.closest('.projects-page')?.setAttribute('data-filtered', '');

    const from = this.#current;
    this.#current = input.closest('.filter-tab');

    // A click mid-slide starts the next slide from where the pad is on screen,
    // not from the tab it was heading to, so it never jumps.
    const start = this.#slide?.playState === 'running' ? this.#onScreen() : from && this.#edges(from);
    this.#slide?.cancel();

    if (!start || input.matches(':focus-visible') || reducedMotion()) {
      return;
    }

    // The site's critically damped spring: it moves on the first frame and
    // settles without overshoot. --reveal holds "<duration>ms <easing>".
    const [, duration, easing] = getComputedStyle(document.documentElement)
      .getPropertyValue('--reveal')
      .trim()
      .match(/^(\d+)ms\s+(.+)$/);

    this.#slide = this.root.animate([start, this.#edges(this.#current)], {
      duration: Number(duration),
      easing,
      pseudoElement: '::before',
    });
  }

  /** The pad's insets as currently drawn, mid-animation included. */
  #onScreen() {
    const { left, right } = getComputedStyle(this.root, '::before');
    return { left, right };
  }

  /** The pad's left/right insets when it sits under the given tab. */
  #edges(tab) {
    const right = this.root.clientWidth - tab.offsetLeft - tab.offsetWidth;
    return { left: `${tab.offsetLeft}px`, right: `${right}px` };
  }
}

/**
 * Plays each entrance when its element scrolls into view instead of at page
 * load, so content below the fold doesn't finish animating off screen. The
 * motion stays in CSS (rise-in, settle-in, draw-line, mask-rise); this only
 * holds those animations on their first frame until the element is 15% of
 * the viewport into view.
 */
class ScrollReveal extends Component {
  static #ENTRANCES = new Set(['rise-in', 'settle-in', 'draw-line', 'mask-rise']);

  static #entrancesIn(root) {
    return document
      .getAnimations()
      .filter((a) => ScrollReveal.#ENTRANCES.has(a.animationName) && root.contains(a.effect?.target));
  }

  /**
   * Rewinds every entrance in `root` and reveals the page again, as a fresh
   * load would. Used when Back restores a page with its entrances finished.
   * @param {HTMLElement} root
   * @param {(reveal: ScrollReveal) => void} onStart receives the new reveal
   */
  static replay(root, onStart) {
    const entrances = ScrollReveal.#entrancesIn(root);
    for (const animation of entrances) {
      animation.pause();
      animation.currentTime = 0;
    }
    // Hold them at the start until the browser draws again: Chrome can leave
    // a restored page undrawn for ~600ms, and they would finish unseen.
    requestAnimationFrame(() => {
      for (const animation of entrances) {
        animation.play();
      }
      onStart(new ScrollReveal(root));
    });
  }

  /** @param {HTMLElement} root */
  constructor(root) {
    super(root);

    /** @type {Map<Element, Animation[]>} */
    const held = new Map();

    for (const animation of ScrollReveal.#entrancesIn(root)) {
      const target = animation.effect.target;
      held.set(target, [...(held.get(target) ?? []), animation]);
    }

    // Read every position before pausing anything: pausing between reads
    // would force a style recalculation on each one.
    const visible = [...held.keys()].filter((el) => el.getBoundingClientRect().top < innerHeight);
    for (const el of visible) {
      held.delete(el);
    }

    for (const animation of [...held.values()].flat()) {
      animation.pause();
      animation.currentTime = 0;
    }

    if (held.size === 0) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        // The page-load stagger delays would only be lag here: the first
        // element in a batch moves at once, the rest follow 50ms apart.
        const arrived = entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target);

        arrived.forEach((target, index) => {
          observer.unobserve(target);
          // A row the filter re-styled has a new animation; skip the old one.
          for (const animation of held.get(target)) {
            if (animation.playState === 'paused') {
              animation.currentTime = Math.max(0, animation.effect.getTiming().delay - index * 50);
              animation.play();
            }
          }
          held.delete(target);
        });
      },
      { rootMargin: '0px 0px -15% 0px' },
    );

    for (const target of held.keys()) {
      observer.observe(target);
    }
    this.signal.addEventListener('abort', () => observer.disconnect());
  }
}

/**
 * Mono labels decode like a terminal readout once on load: characters cycle
 * through random glyphs, then settle left to right. Mono type keeps the width
 * fixed; under reduced motion the text simply shows as written.
 */
class ScrambleText extends Component {
  static #GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  static #DURATION_MS = 700;
  // Swapping glyphs every frame reads as noise; ~22 swaps a second reads as letters.
  static #SWAP_MS = 45;

  /** @param {HTMLElement} root */
  constructor(root) {
    super(root);

    if (reducedMotion()) {
      return;
    }

    const text = root.textContent;
    let start;
    let lastSwap = -Infinity;

    const tick = (now) => {
      if (this.signal.aborted) {
        root.textContent = text;
        return;
      }

      start ??= now;
      const progress = Math.min((now - start) / ScrambleText.#DURATION_MS, 1);

      if (now - lastSwap >= ScrambleText.#SWAP_MS || progress === 1) {
        lastSwap = now;
        const settled = Math.floor(progress * text.length);
        root.textContent = [...text]
          .map((char, i) => (i < settled || !/[a-z0-9]/i.test(char) ? char : ScrambleText.#glyph()))
          .join('');
      }

      if (progress < 1) {
        requestAnimationFrame(tick);
      }
    };

    requestAnimationFrame(tick);
  }

  static #glyph() {
    return ScrambleText.#GLYPHS[Math.floor(Math.random() * ScrambleText.#GLYPHS.length)];
  }
}

/**
 * Gives the mobile menu its closing animation in browsers without the CSS
 * `overlay` property (Firefox, Zen), which hide a closing popover at once.
 * Just before it hides, data-closing keeps it drawn (see style.css) so the
 * 150ms fade and lift play out, as they do in Chrome and Safari.
 */
class MenuExit extends Component {
  /** @param {HTMLElement} root the [popover] menu */
  constructor(root) {
    super(root);

    this.listen(root, 'beforetoggle', (event) => {
      root.toggleAttribute('data-closing', event.newState === 'closed');
    });

    const done = (event) => {
      if (event.propertyName === 'opacity' && !root.matches(':popover-open')) {
        root.removeAttribute('data-closing');
      }
    };
    this.listen(root, 'transitionend', done);
    this.listen(root, 'transitioncancel', done);
  }
}

// --------------------------------------------------------------------------
// Bootstrap
// --------------------------------------------------------------------------

const theme = new ThemeManager();
const sound = new SoundEngine();

/**
 * Maps data-component names in the markup to their enhancement. The warehouse
 * simulation is only on the home page, so it is loaded on demand.
 */
const registry = {
  'theme-toggle': (el) => new ThemeToggle(el, theme),
  'copy-email': (el) => new CopyEmailButton(el, sound),
  'back-link': (el) => new BackLink(el),
  scramble: (el) => new ScrambleText(el),
  'filter-tabs': (el) => new FilterTabs(el),
  'warehouse-floor': async (el) => {
    const { WarehouseFloor } = await import('./warehouse.js');
    return new WarehouseFloor(el);
  },
};

for (const el of document.querySelectorAll('[data-component]')) {
  registry[el.dataset.component]?.(el);
}

const menu = document.querySelector('.mobile-nav');
if (menu && !CSS.supports('overlay: auto')) {
  new MenuExit(menu);
}

const main = document.querySelector('.site-main');
if (main) {
  let reveal = new ScrollReveal(main);
  // Back can restore a page from the back/forward cache exactly as it was
  // left, entrances long finished: restart them when it is shown again.
  // (Pages are prefetched, not prerendered, so a new page always loads in
  // view and plays its own entrances.)
  addEventListener('pagereveal', () => {
    reveal.destroy();
    ScrollReveal.replay(main, (started) => (reveal = started));
  });
}

// Press T anywhere (outside form fields) to switch theme. Keyboard switches
// cross-fade briefly (no wipe); only the button click plays the wipe.
document.addEventListener('keydown', (event) => {
  const typing = event.target.closest?.('input:not([type="radio"]), textarea, select, [contenteditable]');
  if (event.key.toLowerCase() !== 't' || event.metaKey || event.ctrlKey || event.altKey || typing) {
    return;
  }

  theme.toggle();
});

// Sounds land on the frame the change shows: the theme when its colours
// flip (higher going light, lower going dark), the filter as its pad moves.
// Links and other buttons stay silent; the page change is their feedback.
theme.addEventListener('change', (event) => sound.play('toggle', event.detail === 'light' ? 1.12 : 0.9));

document.addEventListener('change', (event) => {
  if (event.target.matches('.filter-tab input')) {
    sound.play('tick');
  }
});

for (const el of document.querySelectorAll('[data-current-year]')) {
  el.textContent = new Date().getFullYear();
}
