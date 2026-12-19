import { Component, createElement } from './core/Component.js';
import { Router } from './core/Router.js';
import { SoundEngine } from './core/SoundEngine.js';
import { ThemeManager } from './core/ThemeManager.js';
import { PortfolioRepository } from './data/PortfolioRepository.js';
import { Footer } from './components/Footer.js';
import { Header } from './components/Header.js';
import { AboutPage } from './pages/AboutPage.js';
import { DetailPage } from './pages/DetailPage.js';
import { ExperiencePage } from './pages/ExperiencePage.js';
import { HomePage } from './pages/HomePage.js';
import { ProjectsPage } from './pages/ProjectsPage.js';

/**
 * Root application controller composing core services and swapping
 * page components polymorphically based on the active route.
 */
export class App extends Component<HTMLDivElement> {
  private readonly repository = new PortfolioRepository();
  private readonly router = new Router();
  private readonly theme = new ThemeManager();
  private readonly sound = new SoundEngine();

  private readonly header: Header;
  private readonly footer: Footer;

  private mainEl: HTMLElement | null = null;
  private activePage: Component<HTMLElement> | null = null;

  public constructor() {
    super();

    this.header = new Header(
      this.repository.profile.name,
      this.router,
      this.theme,
      this.sound
    );
    this.footer = new Footer(this.repository.profile);
  }

  protected override createView(): HTMLDivElement {
    const main = createElement('main', {
      className: 'app-main',
      attrs: { id: 'main-content' },
    });
    this.mainEl = main;

    return createElement('div', { className: 'app-shell' }, [main]);
  }

  protected override onMount(): void {
    const shell = this.element;
    const main = this.mainEl!;

    this.header.mount(shell);
    shell.insertBefore(this.header.element, main);
    this.footer.mount(shell);

    this.renderRoute(this.router.currentPath);

    const unsubscribeRoute = this.router.subscribe((path) => {
      this.renderRoute(path);
    });
    this.addCleanup(unsubscribeRoute);

    this.listen(window, 'keydown', (event) => {
      this.handleShortcut(event);
    });

    this.preloadImagesWhenIdle();
  }

  private preloadImagesWhenIdle(): void {
    const run = (): void => {
      for (const src of this.repository.getAllImagePaths()) {
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
      }
    };

    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };

    if (typeof idleWindow.requestIdleCallback === 'function') {
      const handle = idleWindow.requestIdleCallback(run, { timeout: 1500 });
      this.addCleanup(() => idleWindow.cancelIdleCallback?.(handle));
    } else {
      const timer = window.setTimeout(run, 350);
      this.addCleanup(() => window.clearTimeout(timer));
    }
  }

  protected override onUnmount(): void {
    this.activePage?.destroy();
    this.activePage = null;

    this.header.destroy();
    this.footer.destroy();
    this.router.destroy();
  }

  private renderRoute(path: string): void {
    if (!this.mainEl) {
      return;
    }

    this.activePage?.destroy();

    const { page, title } = this.resolvePage(path);
    this.activePage = page;
    document.title = title;

    page.renderInto(this.mainEl);
  }

  private resolvePage(path: string): { page: Component<HTMLElement>; title: string } {
    const brand = this.repository.profile.name;

    if (path === '/experience') {
      return {
        page: new ExperiencePage(this.repository, this.router, this.sound),
        title: `Experience · ${brand}`,
      };
    }

    if (path === '/projects') {
      return {
        page: new ProjectsPage(this.repository, this.router, this.sound),
        title: `Projects · ${brand}`,
      };
    }

    if (path === '/about') {
      return {
        page: new AboutPage(this.repository),
        title: `About · ${brand}`,
      };
    }

    const detailEntry = this.repository.findByPath(path);
    if (detailEntry) {
      return {
        page: new DetailPage(detailEntry, this.repository, this.router, this.sound),
        title: `${detailEntry.displayTitle} · ${brand}`,
      };
    }

    return {
      page: new HomePage(this.repository, this.router, this.sound),
      title: `${brand} · Robotics & Physical AI`,
    };
  }

  private handleShortcut(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }

    if (event.key.toLowerCase() === 't') {
      this.sound.play('theme');
      this.theme.toggle({
        clientX: window.innerWidth - 56,
        clientY: 32,
      });
    }
  }
}
