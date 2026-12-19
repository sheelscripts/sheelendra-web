import { Component, createElement } from '../core/Component.js';
import { Icons } from '../core/Icons.js';
import { Router } from '../core/Router.js';
import { SoundEngine } from '../core/SoundEngine.js';
import {
  ExperienceRecord,
  ProjectRecord,
  type PortfolioEntry,
  type PortfolioRepository,
} from '../data/PortfolioRepository.js';
import { createResilientImage } from '../components/ResilientImage.js';

/**
 * Polymorphic detail page shared by both ExperienceRecord and ProjectRecord.
 * Displays overview, numbered technical notes, outcome/stack sidebar,
 * and Next-only sequential navigation.
 */
export class DetailPage extends Component<HTMLElement> {
  public constructor(
    private readonly entry: PortfolioEntry,
    private readonly repository: PortfolioRepository,
    private readonly router: Router,
    private readonly sound: SoundEngine
  ) {
    super();
  }

  protected override createView(): HTMLElement {
    const isProject = this.entry instanceof ProjectRecord;
    const backPath = isProject ? '/projects' : '/experience';
    const backLabel = isProject ? 'Back to Projects' : 'Back to Experience';

    const backLink = createElement(
      'a',
      { className: 'back-link editorial-link' },
      [Icons.arrowLeft(14), backLabel]
    );
    this.router.bindLink(backLink, backPath, () => this.sound.play('nav'));

    const meta = createElement('div', { className: 'detail-meta' });
    this.entry.metaLabels.forEach((label, index) => {
      if (index > 0) {
        meta.appendChild(document.createTextNode(' · '));
      }
      meta.appendChild(
        createElement('span', {
          className: index === 0 ? 'tabular-nums' : undefined,
          text: label,
        })
      );
    });

    const buttons = this.createActionButtons();

    const header = createElement('header', { className: 'detail-header' }, [
      meta,
      createElement('h1', { className: 'detail-title', text: this.entry.displayTitle }),
      createElement('p', { className: 'detail-subtitle', text: this.entry.displaySubtitle }),
      buttons.childElementCount > 0 ? buttons : null,
    ]);

    const heroMedia = createElement('div', { className: 'detail-hero-media' }, [
      createElement('div', { className: 'detail-hero-frame' }, [
        createResilientImage({
          src: this.entry.image,
          alt: this.entry.imageAlt,
          id: this.entry.id,
          eager: true,
        }),
      ]),
    ]);

    const pointsList = createElement('ol', { className: 'detail-points' });
    this.entry.bulletPoints.forEach((text, index) => {
      pointsList.appendChild(
        createElement('li', { className: 'detail-point' }, [
          createElement('span', {
            className: 'detail-point-index tabular-nums',
            text: String(index + 1).padStart(2, '0'),
          }),
          createElement('span', { className: 'prose-justify', text }),
        ])
      );
    });

    const prose = createElement('div', { className: 'detail-prose' }, [
      createElement('section', {}, [
        createElement('h2', { className: 'detail-section-label', text: 'Overview' }),
        createElement('p', {
          className: 'detail-overview prose-justify',
          text: this.entry.abstractText,
        }),
      ]),
      createElement('section', {}, [
        createElement('h2', {
          className: 'detail-section-label',
          text: isProject ? 'Architecture & Highlights' : 'Contributions',
        }),
        pointsList,
      ]),
    ]);

    const sidebar = createElement('aside', { className: 'detail-sidebar' }, [
      createElement('div', {}, [
        createElement('h2', { className: 'detail-section-label', text: 'Outcome' }),
        createElement('p', { className: 'detail-impact', text: this.entry.outcomeText }),
      ]),
      createElement('div', { className: 'detail-sidebar-block--stack' }, [
        createElement('h2', { className: 'detail-section-label', text: 'Stack' }),
        createElement('p', { className: 'detail-stack', text: this.entry.stack.join(' · ') }),
      ]),
    ]);

    const contentGrid = createElement('div', { className: 'detail-content-grid' }, [
      prose,
      sidebar,
    ]);

    const nextNav = this.createNextNavigation();

    const container = createElement('div', { className: 'container' }, [
      backLink,
      header,
      heroMedia,
      contentGrid,
      nextNav,
    ]);

    return createElement('article', { className: 'detail-page page-enter' }, [container]);
  }

  private createActionButtons(): HTMLDivElement {
    const buttons = createElement('div', { className: 'detail-buttons' });

    if (this.entry instanceof ProjectRecord) {
      if (this.entry.liveUrl) {
        buttons.appendChild(
          createElement(
            'a',
            {
              className: 'btn btn-primary',
              attrs: {
                href: this.entry.liveUrl,
                target: '_blank',
                rel: 'noopener noreferrer',
              },
            },
            ['Live demo', Icons.arrowUpRight(14)]
          )
        );
      }

      if (this.entry.sourceUrl) {
        buttons.appendChild(
          createElement(
            'a',
            {
              className: 'btn btn-outline',
              attrs: {
                href: this.entry.sourceUrl,
                target: '_blank',
                rel: 'noopener noreferrer',
              },
            },
            ['GitHub', Icons.arrowUpRight(14)]
          )
        );
      }
    } else if (this.entry instanceof ExperienceRecord) {
      buttons.appendChild(
        createElement(
          'a',
          {
            className: 'btn btn-outline',
            attrs: {
              href: this.entry.organizationUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
          },
          [this.entry.organization, Icons.arrowUpRight(14)]
        )
      );
    }

    return buttons;
  }

  private createNextNavigation(): HTMLElement | null {
    const nextEntry = this.repository.getNextEntry(this.entry);
    if (!nextEntry) {
      return null;
    }

    const nextLabel =
      nextEntry instanceof ExperienceRecord ? nextEntry.organization : nextEntry.displayTitle;

    const card = createElement('a', { className: 'next-card' }, [
      createElement('span', { className: 'next-card-label' }, ['Next', Icons.arrowRight(14)]),
      createElement('span', { className: 'next-card-title', text: nextLabel }),
    ]);
    this.router.bindLink(card, nextEntry.detailPath, () => this.sound.play('nav'));

    return createElement('nav', { className: 'next-nav', attrs: { 'aria-label': 'Next entry' } }, [
      card,
    ]);
  }
}
