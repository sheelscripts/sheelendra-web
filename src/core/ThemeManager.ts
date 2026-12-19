export type ThemeMode = 'dark' | 'light';
export type ThemeChangeListener = (mode: ThemeMode) => void;

/**
 * Encapsulates theme persistence, DOM class synchronization,
 * and circular View Transition wipe animations.
 */
export class ThemeManager {
  private static readonly STORAGE_KEY = 'sheelendra-theme';

  private mode: ThemeMode;
  private readonly listeners = new Set<ThemeChangeListener>();

  public constructor() {
    this.mode = this.readInitialTheme();
    this.applyToDom(this.mode);
  }

  public get current(): ThemeMode {
    return this.mode;
  }

  public subscribe(listener: ThemeChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public toggle(origin?: { clientX: number; clientY: number }): void {
    const next: ThemeMode = this.mode === 'dark' ? 'light' : 'dark';
    this.setTheme(next, origin);
  }

  public setTheme(next: ThemeMode, origin?: { clientX: number; clientY: number }): void {
    if (next === this.mode) {
      return;
    }

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const startTransition =
      typeof document.startViewTransition === 'function'
        ? document.startViewTransition.bind(document)
        : null;

    if (!startTransition || prefersReduced || !origin) {
      this.commitTheme(next);
      return;
    }

    const x = origin.clientX;
    const y = origin.clientY;
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = startTransition(() => {
      this.commitTheme(next);
    });

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${maxRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 520,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {});
  }

  private commitTheme(next: ThemeMode): void {
    this.mode = next;
    this.applyToDom(next);

    try {
      localStorage.setItem(ThemeManager.STORAGE_KEY, next);
    } catch {
      /* Ignore storage quota or privacy restrictions. */
    }

    for (const listener of this.listeners) {
      listener(this.mode);
    }
  }

  private readInitialTheme(): ThemeMode {
    try {
      const stored = localStorage.getItem(ThemeManager.STORAGE_KEY);
      if (stored === 'light' || stored === 'dark') {
        return stored;
      }
    } catch {
      /* Ignore storage access errors. */
    }

    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  }

  private applyToDom(mode: ThemeMode): void {
    const root = document.documentElement;

    if (mode === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', mode === 'dark' ? '#0A0A09' : '#F8F6F1');
    }
  }
}
