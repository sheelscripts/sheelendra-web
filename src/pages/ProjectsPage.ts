import { Component, createElement } from '../core/Component.js';
import { Icons } from '../core/Icons.js';
import { Router } from '../core/Router.js';
import { SoundEngine } from '../core/SoundEngine.js';
import type { PortfolioRepository, ProjectCategory } from '../data/PortfolioRepository.js';
import { createResilientImage } from '../components/ResilientImage.js';

interface FilterBarRefs {
  bar: HTMLDivElement;
  indicator: HTMLSpanElement;
  buttons: Array<{ category: ProjectCategory; button: HTMLButtonElement }>;
}

/**
 * Filterable index page presenting engineering projects in horizontal rows
 * with a smooth sliding active category indicator.
 */
export class ProjectsPage extends Component<HTMLElement> {
  private activeCategory: ProjectCategory = 'All';
  private listEl: HTMLDivElement | null = null;
  private readonly filterBars: FilterBarRefs[] = [];
  private resizeObserver: ResizeObserver | null = null;

  public constructor(
    private readonly repository: PortfolioRepository,
    private readonly router: Router,
    private readonly sound: SoundEngine
  ) {
    super();
  }

  protected override createView(): HTMLElement {
    const desktopBar = this.createFilterBar('filter-tabs filter-tabs--desktop');
    const mobileBar = this.createFilterBar('filter-tabs filter-tabs--mobile');

    const header = createElement('div', { className: 'page-header' }, [
      createElement('div', { className: 'page-header-row' }, [
        createElement('h1', { className: 'page-title', text: 'Projects' }),
        desktopBar.bar,
      ]),
      mobileBar.bar,
    ]);

    const listEl = createElement('div', { className: 'entry-list' });
    this.listEl = listEl;
    this.renderProjects();

    const container = createElement('div', { className: 'container' }, [header, listEl]);
    return createElement('section', { className: 'page-section page-enter' }, [container]);
  }

  protected override onMount(): void {
    for (const group of this.filterBars) {
      for (const entry of group.buttons) {
        this.listen(entry.button, 'click', () => {
          if (this.activeCategory === entry.category) {
            return;
          }

          this.sound.play('default');
          this.activeCategory = entry.category;
          this.syncTabStates(true);
          this.renderProjects();
        });
      }
    }

    this.resizeObserver = new ResizeObserver(() => {
      this.syncIndicators(false);
    });

    for (const group of this.filterBars) {
      this.resizeObserver.observe(group.bar);
    }

    window.requestAnimationFrame(() => {
      this.syncIndicators(false);
    });
  }

  protected override onUnmount(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  private createFilterBar(className: string): FilterBarRefs {
    const indicator = createElement('span', {
      className: 'filter-tab-indicator',
      attrs: { 'aria-hidden': 'true' },
    });

    const bar = createElement(
      'div',
      {
        className,
        attrs: { role: 'tablist', 'aria-label': 'Filter projects by domain' },
      },
      [indicator]
    );

    const buttons: Array<{ category: ProjectCategory; button: HTMLButtonElement }> = [];

    for (const category of this.repository.categories) {
      const button = createElement('button', {
        className: 'filter-tab',
        text: category,
        attrs: {
          type: 'button',
          role: 'tab',
          'aria-selected': String(category === this.activeCategory),
        },
      });

      buttons.push({ category, button });
      bar.appendChild(button);
    }

    const refs: FilterBarRefs = { bar, indicator, buttons };
    this.filterBars.push(refs);
    return refs;
  }

  private syncTabStates(animate: boolean): void {
    for (const group of this.filterBars) {
      for (const entry of group.buttons) {
        entry.button.setAttribute('aria-selected', String(entry.category === this.activeCategory));
      }
    }

    this.syncIndicators(animate);
  }

  private syncIndicators(animate: boolean): void {
    for (const group of this.filterBars) {
      const active = group.buttons.find((entry) => entry.category === this.activeCategory);
      if (!active || active.button.offsetWidth === 0) {
        continue;
      }

      if (!animate) {
        group.indicator.style.transition = 'none';
      }

      group.indicator.style.width = `${active.button.offsetWidth}px`;
      group.indicator.style.transform = `translateX(${active.button.offsetLeft - 4}px)`;

      if (!animate) {
        // Force style flush so subsequent clicks animate smoothly.
        void group.indicator.offsetWidth;
        group.indicator.style.transition = '';
      }
    }
  }

  private renderProjects(): void {
    if (!this.listEl) {
      return;
    }

    this.listEl.replaceChildren();

    this.repository.getProjects(this.activeCategory).forEach((project, index) => {
      const mediaLink = createElement(
        'a',
        {
          className: 'entry-media-link',
          attrs: { 'aria-label': `Read details for ${project.title}` },
        },
        [
          createElement('div', { className: 'entry-media-frame' }, [
            createResilientImage({
              src: project.image,
              alt: project.imageAlt,
              id: project.id,
            }),
          ]),
        ]
      );
      this.router.bindLink(mediaLink, project.detailPath, () => this.sound.play('nav'));

      const titleLink = createElement('a', { text: project.title });
      this.router.bindLink(titleLink, project.detailPath, () => this.sound.play('nav'));

      const detailsLink = createElement('a', {
        className: 'entry-primary-link editorial-link',
        text: 'Read details →',
      });
      this.router.bindLink(detailsLink, project.detailPath, () => this.sound.play('nav'));

      const actions = createElement('div', { className: 'entry-actions' }, [detailsLink]);

      if (project.liveUrl) {
        actions.appendChild(
          createElement(
            'a',
            {
              className: 'entry-secondary-link editorial-link',
              attrs: {
                href: project.liveUrl,
                target: '_blank',
                rel: 'noopener noreferrer',
              },
            },
            ['Live demo', Icons.arrowUpRight(13)]
          )
        );
      }

      if (project.sourceUrl) {
        actions.appendChild(
          createElement(
            'a',
            {
              className: 'entry-secondary-link editorial-link',
              attrs: {
                href: project.sourceUrl,
                target: '_blank',
                rel: 'noopener noreferrer',
              },
            },
            ['GitHub', Icons.arrowUpRight(13)]
          )
        );
      }

      const row = createElement('article', { className: 'entry-row reveal-row' }, [
        createElement('div', { className: 'entry-media' }, [mediaLink]),
        createElement('div', { className: 'entry-body' }, [
          createElement('h2', { className: 'entry-title' }, [titleLink]),
          createElement('p', { className: 'entry-meta' }, [
            project.category,
            ' · ',
            createElement('span', { className: 'tabular-nums', text: project.dateLabel }),
          ]),
          createElement('p', {
            className: 'entry-summary prose-justify',
            text: project.summary,
          }),
          actions,
        ]),
      ]);
      row.style.setProperty('--stagger', String(index));

      this.listEl!.appendChild(row);
    });
  }
}
