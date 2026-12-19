import { Component, createElement } from '../core/Component.js';
import { Icons } from '../core/Icons.js';
import { Router } from '../core/Router.js';
import { SoundEngine } from '../core/SoundEngine.js';
import { ThemeManager, type ThemeMode } from '../core/ThemeManager.js';

interface NavItem {
  label: string;
  path: string;
}

/**
 * Persistent site header with brand link, desktop navigation,
 * theme toggle (Paper / Obsidian), and responsive mobile menu drawer.
 */
export class Header extends Component<HTMLElement> {
  private static readonly NAV_ITEMS: readonly NavItem[] = [
    { label: 'Home', path: '/' },
    { label: 'Experience', path: '/experience' },
    { label: 'Projects', path: '/projects' },
    { label: 'About', path: '/about' },
  ];

  private readonly desktopLinks = new Map<string, HTMLAnchorElement>();
  private readonly mobileLinks = new Map<string, HTMLAnchorElement>();
  private themeBtn: HTMLButtonElement | null = null;
  private menuBtn: HTMLButtonElement | null = null;
  private mobileSheet: HTMLDivElement | null = null;
  private menuOpen = false;

  public constructor(
    private readonly brandName: string,
    private readonly router: Router,
    private readonly theme: ThemeManager,
    private readonly sound: SoundEngine
  ) {
    super();
  }

  protected override createView(): HTMLElement {
    const brandLink = createElement('a', {
      className: 'brand-link',
      text: this.brandName,
    });
    this.router.bindLink(brandLink, '/', () => {
      this.sound.play('nav');
      this.setMenuOpen(false);
    });

    const desktopNav = createElement('nav', {
      className: 'desktop-nav',
      attrs: { 'aria-label': 'Primary' },
    });

    const mobileList = createElement('ul', { className: 'mobile-nav-list' });

    for (const item of Header.NAV_ITEMS) {
      const desktopLink = createElement('a', {
        className: 'editorial-link',
        text: item.label,
      });
      this.router.bindLink(desktopLink, item.path, () => {
        this.sound.play('nav');
      });
      this.desktopLinks.set(item.path, desktopLink);
      desktopNav.appendChild(desktopLink);

      const mobileLink = createElement(
        'a',
        { className: 'mobile-nav-link' },
        [
          createElement('span', { text: item.label }),
          createElement('span', {
            className: 'mobile-nav-arrow',
            text: '→',
            attrs: { 'aria-hidden': 'true' },
          }),
        ]
      );
      this.router.bindLink(mobileLink, item.path, () => {
        this.sound.play('nav');
        this.setMenuOpen(false);
      });
      this.mobileLinks.set(item.path, mobileLink);
      mobileList.appendChild(createElement('li', {}, [mobileLink]));
    }

    const themeBtn = createElement('button', {
      className: 'theme-toggle',
      attrs: { type: 'button' },
    });
    this.themeBtn = themeBtn;

    const menuBtn = createElement('button', {
      className: 'menu-toggle',
      attrs: {
        type: 'button',
        'aria-expanded': 'false',
        'aria-label': 'Open navigation menu',
      },
    });
    this.menuBtn = menuBtn;

    const headerActions = createElement('div', { className: 'header-actions' }, [
      themeBtn,
      menuBtn,
    ]);

    const inner = createElement('div', { className: 'container header-inner' }, [
      brandLink,
      desktopNav,
      headerActions,
    ]);

    const mobileInner = createElement('div', { className: 'mobile-nav-sheet-inner' }, [
      createElement('nav', { className: 'mobile-nav-content', attrs: { 'aria-label': 'Mobile' } }, [
        mobileList,
      ]),
    ]);

    const mobileSheet = createElement(
      'div',
      {
        className: 'mobile-nav-sheet',
        attrs: { 'data-open': 'false', 'aria-hidden': 'true' },
      },
      [mobileInner]
    );
    this.mobileSheet = mobileSheet;

    this.renderThemeButton(this.theme.current);
    this.renderMenuButton();
    this.updateActiveRoute(this.router.currentPath);

    return createElement('header', { className: 'site-header' }, [inner, mobileSheet]);
  }

  protected override onMount(): void {
    if (this.themeBtn) {
      this.listen(this.themeBtn, 'click', (event) => {
        this.sound.play('theme');
        this.theme.toggle({ clientX: event.clientX, clientY: event.clientY });
      });
    }

    if (this.menuBtn) {
      this.listen(this.menuBtn, 'click', () => {
        this.sound.play('default');
        this.setMenuOpen(!this.menuOpen);
      });
    }

    const unsubscribeTheme = this.theme.subscribe((mode) => {
      this.renderThemeButton(mode);
    });
    const unsubscribeRoute = this.router.subscribe((path) => {
      this.updateActiveRoute(path);
      this.setMenuOpen(false);
    });

    this.addCleanup(unsubscribeTheme);
    this.addCleanup(unsubscribeRoute);
  }

  public updateActiveRoute(currentPath: string): void {
    for (const item of Header.NAV_ITEMS) {
      const isActive =
        item.path === '/'
          ? currentPath === '/'
          : currentPath === item.path || currentPath.startsWith(`${item.path}/`);

      const desktopLink = this.desktopLinks.get(item.path);
      const mobileLink = this.mobileLinks.get(item.path);

      if (desktopLink) {
        desktopLink.dataset.active = String(isActive);
        if (isActive) {
          desktopLink.setAttribute('aria-current', 'page');
        } else {
          desktopLink.removeAttribute('aria-current');
        }
      }

      if (mobileLink) {
        mobileLink.dataset.active = String(isActive);
        if (isActive) {
          mobileLink.setAttribute('aria-current', 'page');
        } else {
          mobileLink.removeAttribute('aria-current');
        }
      }
    }
  }

  private renderThemeButton(mode: ThemeMode): void {
    if (!this.themeBtn) {
      return;
    }

    const isDark = mode === 'dark';
    const nextLabel = isDark ? 'Switch to light theme' : 'Switch to dark theme';
    this.themeBtn.setAttribute('aria-label', nextLabel);
    this.themeBtn.setAttribute('title', `${nextLabel} (T)`);

    this.themeBtn.replaceChildren(
      isDark ? Icons.moon() : Icons.sun(),
      createElement('span', {
        className: 'theme-toggle-label',
        text: isDark ? 'Obsidian' : 'Paper',
      })
    );
  }

  private renderMenuButton(): void {
    if (!this.menuBtn) {
      return;
    }

    this.menuBtn.setAttribute('aria-expanded', String(this.menuOpen));
    this.menuBtn.setAttribute(
      'aria-label',
      this.menuOpen ? 'Close navigation menu' : 'Open navigation menu'
    );
    this.menuBtn.replaceChildren(this.menuOpen ? Icons.close() : Icons.menu());
  }

  private setMenuOpen(open: boolean): void {
    this.menuOpen = open;
    this.renderMenuButton();

    if (!this.mobileSheet) {
      return;
    }

    this.mobileSheet.setAttribute('data-open', String(open));
    this.mobileSheet.setAttribute('aria-hidden', String(!open));
  }
}
