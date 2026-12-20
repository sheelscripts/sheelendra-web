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
 * Synthesises a short tactile click with Web Audio. The audio context is
 * created lazily on first use, since browsers only allow it after a gesture.
 */
class SoundEngine {
  static #RATES = { default: 1.06, theme: 1.14, nav: 1.0, key: 1.24 };

  #context = null;
  #click = null;

  /** @param {'default' | 'theme' | 'nav' | 'key'} [variant] */
  play(variant = 'default') {
    try {
      this.#context ??= new AudioContext({ latencyHint: 'interactive' });
      this.#click ??= SoundEngine.#buildClick(this.#context);

      if (this.#context.state !== 'running') {
        this.#context.resume().catch(() => {});
      }

      const source = this.#context.createBufferSource();
      source.buffer = this.#click;
      source.playbackRate.value = SoundEngine.#RATES[variant] * (0.97 + Math.random() * 0.06);
      source.connect(this.#context.destination);
      source.start();
    } catch {
      // Audio is a nicety; skip it when the browser blocks or lacks Web Audio.
    }
  }

  static #buildClick(context) {
    const rate = context.sampleRate;
    const length = Math.ceil(rate * 0.026);
    const buffer = context.createBuffer(1, length, rate);
    const samples = buffer.getChannelData(0);
    let noise = 0;

    for (let i = 0; i < length; i++) {
      const t = i / rate;
      noise += 0.32 * (Math.random() * 2 - 1 - noise);

      const tap = Math.sin(2 * Math.PI * 690 * t) * Math.exp(-310 * t);
      const contact = noise * Math.exp(-570 * t);
      samples[i] = Math.min(1, t / 0.0004) * (0.018 * tap + 0.01 * contact);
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

    const wipe = Boolean(origin) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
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
    this.listen(root, 'click', (event) => (event.detail ? this.toggle() : theme.toggle()));
    this.listen(theme, 'change', () => this.#syncLabel());
    this.#syncLabel();
  }

  /** Switches theme with the wipe growing out of this button. */
  toggle() {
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
  #resetTimer = 0;

  /** @param {HTMLAnchorElement} root */
  constructor(root) {
    super(root);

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

  /** @param {HTMLFieldSetElement} root */
  constructor(root) {
    super(root);
    this.#current = root.querySelector(':checked')?.closest('.filter-tab');
    this.listen(root, 'change', (event) => this.#select(event.target));
  }

  #select(input) {
    // From now on, filtered rows use the quick filter fade (see style.css).
    this.root.closest('.projects-page')?.setAttribute('data-filtered', '');

    const from = this.#current;
    this.#current = input.closest('.filter-tab');

    if (
      !from ||
      input.matches(':focus-visible') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    this.root.animate([this.#edges(from), this.#edges(this.#current)], {
      duration: 250,
      easing: getComputedStyle(document.documentElement).getPropertyValue('--ease-in-out').trim(),
      pseudoElement: '::before',
    });
  }

  /** The pad's left/right insets when it sits under the given tab. */
  #edges(tab) {
    const right = this.root.clientWidth - tab.offsetLeft - tab.offsetWidth;
    return { left: `${tab.offsetLeft}px`, right: `${right}px` };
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
  'copy-email': (el) => new CopyEmailButton(el),
  'back-link': (el) => new BackLink(el),
  'filter-tabs': (el) => new FilterTabs(el),
  'warehouse-floor': async (el) => {
    const { WarehouseFloor } = await import('./warehouse.js');
    return new WarehouseFloor(el);
  },
};

for (const el of document.querySelectorAll('[data-component]')) {
  registry[el.dataset.component]?.(el);
}

// Press T anywhere (outside form fields) to switch theme. Keyboard actions
// switch instantly; only the button click plays the wipe.
document.addEventListener('keydown', (event) => {
  const typing = event.target.closest?.('input:not([type="radio"]), textarea, select, [contenteditable]');
  if (event.key.toLowerCase() !== 't' || event.metaKey || event.ctrlKey || event.altKey || typing) {
    return;
  }

  sound.play('theme');
  theme.toggle();
});

// Tactile click on links and buttons, on the same frame as the visual press:
// pointer-down for mouse and pen, click for touch (so a scroll never clicks)
// and for keyboard activation.
const playPress = (event) => {
  const target = event.target.closest('a, button');
  if (target) {
    const variant = target.matches('.theme-toggle')
      ? 'theme'
      : target.matches('a:not([data-component])')
        ? 'nav'
        : 'default';
    sound.play(variant);
  }
  return Boolean(target);
};

let pressedByPointer = false;

document.addEventListener('pointerdown', (event) => {
  if (event.pointerType !== 'touch' && event.button === 0) {
    pressedByPointer = playPress(event);
  }
});

document.addEventListener('pointerup', () => {
  // click (if any) is dispatched before this runs, so it can still see the flag.
  setTimeout(() => (pressedByPointer = false));
});

document.addEventListener('click', (event) => {
  if (!pressedByPointer) {
    playPress(event);
  }
});

document.addEventListener('change', (event) => {
  if (event.target.matches('.filter-tab input')) {
    sound.play();
  }
});

for (const el of document.querySelectorAll('[data-current-year]')) {
  el.textContent = new Date().getFullYear();
}
