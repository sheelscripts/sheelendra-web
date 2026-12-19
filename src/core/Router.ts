export type RouteChangeListener = (path: string) => void;

/**
 * Encapsulated client-side router built directly on the History API.
 */
export class Router {
  private path: string;
  private readonly listeners = new Set<RouteChangeListener>();
  private readonly boundPopState: () => void;

  public constructor() {
    this.path = Router.normalize(window.location.pathname);

    this.boundPopState = () => {
      this.path = Router.normalize(window.location.pathname);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      this.emit();
    };

    window.addEventListener('popstate', this.boundPopState);
  }

  public static normalize(pathname: string): string {
    return pathname.replace(/\/+$/, '') || '/';
  }

  public get currentPath(): string {
    return this.path;
  }

  public subscribe(listener: RouteChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public navigate(rawPath: string): void {
    const nextPath = Router.normalize(rawPath);

    if (nextPath === this.path) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    window.history.pushState({}, '', nextPath);
    this.path = nextPath;
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    this.emit();
  }

  /** Attaches standard link-interception behavior for internal SPA navigation. */
  public bindLink(anchor: HTMLAnchorElement, path: string, onBeforeNavigate?: () => void): void {
    anchor.href = path;

    anchor.addEventListener('click', (event: MouseEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      ) {
        return;
      }

      event.preventDefault();
      onBeforeNavigate?.();
      this.navigate(path);
    });
  }

  public destroy(): void {
    window.removeEventListener('popstate', this.boundPopState);
    this.listeners.clear();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.path);
    }
  }
}
