import { Component, createElement } from '../core/Component.js';
import { Icons } from '../core/Icons.js';
import { Router } from '../core/Router.js';
import { SoundEngine } from '../core/SoundEngine.js';
import type { PortfolioRepository } from '../data/PortfolioRepository.js';
import { WarehouseFloorComponent } from '../simulation/WarehouseFloorComponent.js';

/**
 * Landing page combining the editorial introduction, interactive warehouse
 * work cell, and symmetric Experience / Projects overview snapshots.
 */
export class HomePage extends Component<HTMLDivElement> {
  private readonly warehouse = new WarehouseFloorComponent();
  private readonly emailButtons: HTMLButtonElement[] = [];
  private canvasSlot: HTMLDivElement | null = null;
  private copyResetTimer: number | null = null;

  public constructor(
    private readonly repository: PortfolioRepository,
    private readonly router: Router,
    private readonly sound: SoundEngine
  ) {
    super();
  }

  protected override createView(): HTMLDivElement {
    const profile = this.repository.profile;

    const metaBar = createElement('div', { className: 'meta-bar' }, [
      createElement('div', { className: 'container meta-bar-inner' }, [
        createElement('span', { text: profile.discipline }),
        createElement('span', { text: profile.location }),
      ]),
    ]);

    const headline = createElement('h1', {
      className: 'hero-headline',
      text: profile.headline,
    });

    const bio = createElement('p', {
      className: 'hero-bio prose-justify',
      text: profile.bio,
    });

    const handle = createElement('p', { className: 'hero-handle' }, [
      'Online, I go by ',
      createElement('span', { className: 'accent-text', text: profile.handle }),
      '.',
    ]);

    const tabletSocials = this.createSocialRow('social-row social-row--tablet');
    const defaultSocials = this.createSocialRow('social-row social-row--default');

    const copyColumn = createElement('div', { className: 'hero-copy' }, [
      createElement('div', { className: 'hero-copy-left' }, [headline, tabletSocials]),
      createElement('div', { className: 'hero-copy-right' }, [bio, handle, defaultSocials]),
    ]);

    const canvasSlot = createElement('div', { className: 'hero-canvas-slot' });
    this.canvasSlot = canvasSlot;

    const heroSection = createElement('section', { className: 'hero-section' }, [
      copyColumn,
      canvasSlot,
    ]);

    const overviewGrid = createElement('section', { className: 'overview-grid' }, [
      this.createExperienceColumn(),
      this.createProjectsColumn(),
    ]);

    const container = createElement('div', { className: 'container' }, [
      heroSection,
      overviewGrid,
    ]);

    return createElement('div', { className: 'page-enter' }, [metaBar, container]);
  }

  protected override onMount(): void {
    if (this.canvasSlot) {
      this.warehouse.mount(this.canvasSlot);
    }

    for (const btn of this.emailButtons) {
      this.listen(btn, 'click', () => {
        this.copyEmail();
      });
    }
  }

  protected override onUnmount(): void {
    if (this.copyResetTimer !== null) {
      window.clearTimeout(this.copyResetTimer);
      this.copyResetTimer = null;
    }

    this.warehouse.destroy();
  }

  private createSocialRow(className: string): HTMLDivElement {
    const profile = this.repository.profile;

    const emailBtn = createElement(
      'button',
      {
        className: 'social-icon-link',
        attrs: {
          type: 'button',
          'aria-label': `Copy email ${profile.email}`,
          title: profile.email,
        },
      },
      [Icons.mail()]
    );
    this.emailButtons.push(emailBtn);

    const githubLink = createElement(
      'a',
      {
        className: 'social-icon-link',
        attrs: {
          href: profile.githubUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          'aria-label': 'GitHub',
          title: 'GitHub',
        },
      },
      [Icons.github()]
    );

    const linkedinLink = createElement(
      'a',
      {
        className: 'social-icon-link',
        attrs: {
          href: profile.linkedinUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          'aria-label': 'LinkedIn',
          title: 'LinkedIn',
        },
      },
      [Icons.linkedin()]
    );

    const xLink = createElement(
      'a',
      {
        className: 'social-icon-link',
        attrs: {
          href: profile.xUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          'aria-label': 'X',
          title: 'X',
        },
      },
      [Icons.x()]
    );

    const divider = createElement('span', {
      className: 'social-divider',
      attrs: { 'aria-hidden': 'true' },
    });

    const cvLink = createElement(
      'a',
      {
        className: 'social-icon-link social-icon-link--accent',
        attrs: {
          href: profile.cvPath,
          target: '_blank',
          rel: 'noopener noreferrer',
          'aria-label': 'Open CV (PDF)',
          title: 'Open CV (PDF)',
        },
      },
      [Icons.fileText()]
    );

    return createElement('div', { className }, [
      emailBtn,
      githubLink,
      linkedinLink,
      xLink,
      divider,
      cvLink,
    ]);
  }

  private createExperienceColumn(): HTMLDivElement {
    const viewAll = createElement(
      'a',
      { className: 'overview-more editorial-link' },
      ['View experience', Icons.arrowRight(13)]
    );
    this.router.bindLink(viewAll, '/experience', () => this.sound.play('nav'));

    const header = createElement('div', { className: 'overview-header' }, [
      createElement('h2', { className: 'section-label', text: 'Experience' }),
      viewAll,
    ]);

    const list = createElement('div', { className: 'snapshot-list' });

    for (const exp of this.repository.getExperiences().slice(0, 2)) {
      const link = createElement('a', { className: 'snapshot-link' }, [
        createElement('div', { className: 'snapshot-top' }, [
          createElement('span', { className: 'snapshot-title', text: exp.shortOrganization }),
          createElement('span', {
            className: 'snapshot-period tabular-nums',
            text: exp.period,
          }),
        ]),
        createElement('p', {
          className: 'snapshot-summary prose-justify',
          text: exp.snapshotBlurb,
        }),
      ]);

      this.router.bindLink(link, exp.detailPath, () => this.sound.play('nav'));
      list.appendChild(createElement('div', { className: 'snapshot-item' }, [link]));
    }

    return createElement('div', { className: 'overview-column' }, [header, list]);
  }

  private createProjectsColumn(): HTMLDivElement {
    const viewAll = createElement(
      'a',
      { className: 'overview-more editorial-link' },
      ['View all projects', Icons.arrowRight(13)]
    );
    this.router.bindLink(viewAll, '/projects', () => this.sound.play('nav'));

    const header = createElement('div', { className: 'overview-header' }, [
      createElement('h2', { className: 'section-label', text: 'Projects' }),
      viewAll,
    ]);

    const list = createElement('div', { className: 'snapshot-list' });

    for (const proj of this.repository.getProjects('All').slice(0, 2)) {
      const link = createElement('a', { className: 'snapshot-link' }, [
        createElement('div', { className: 'snapshot-top' }, [
          createElement('span', { className: 'snapshot-title', text: proj.title }),
          createElement('span', {
            className: 'snapshot-period tabular-nums',
            text: proj.dateLabel,
          }),
        ]),
        createElement('p', {
          className: 'snapshot-summary prose-justify',
          text: proj.snapshotBlurb,
        }),
      ]);

      this.router.bindLink(link, proj.detailPath, () => this.sound.play('nav'));
      list.appendChild(createElement('div', { className: 'snapshot-item' }, [link]));
    }

    return createElement('div', { className: 'overview-column' }, [header, list]);
  }

  private copyEmail(): void {
    this.sound.play('default');

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(this.repository.profile.email).catch(() => {});
    }

    for (const btn of this.emailButtons) {
      btn.setAttribute('aria-label', 'Email copied');
      btn.setAttribute('title', 'Email copied');
      btn.replaceChildren(Icons.check());
    }

    if (this.copyResetTimer !== null) {
      window.clearTimeout(this.copyResetTimer);
    }

    this.copyResetTimer = window.setTimeout(() => {
      for (const btn of this.emailButtons) {
        btn.setAttribute('aria-label', `Copy email ${this.repository.profile.email}`);
        btn.setAttribute('title', this.repository.profile.email);
        btn.replaceChildren(Icons.mail());
      }
      this.copyResetTimer = null;
    }, 2000);
  }
}
