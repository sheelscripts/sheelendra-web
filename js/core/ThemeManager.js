/**
 * Owns the light ("Paper") / dark ("Obsidian") theme: persistence, the
 * <html class="dark"> switch, and the circular view-transition wipe.
 * Dispatches a "change" event with the new mode in event.detail.
 */
export class ThemeManager extends EventTarget {
  static #STORAGE_KEY = 'sheelendra-theme';
  static #THEME_COLORS = { dark: '#0A0A09', light: '#F8F6F1' };

  #mode = document.documentElement.classList.contains('dark') ? 'dark' : 'light';

  /** @returns {'dark' | 'light'} */
  get mode() {
    return this.#mode;
  }

  /** @param {{ x: number, y: number }} [origin] viewport point the wipe grows from */
  toggle(origin) {
    const next = this.#mode === 'dark' ? 'light' : 'dark';
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!document.startViewTransition || reduceMotion || !origin) {
      this.#commit(next);
      return;
    }

    const transition = document.startViewTransition({
      update: () => this.#commit(next),
      types: ['theme'],
    });

    transition.ready
      .then(() => this.#animateWipe(origin))
      .catch(() => {});
  }

  #animateWipe({ x, y }) {
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      {
        duration: 520,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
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
