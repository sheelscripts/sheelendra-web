import { Component, createElement } from '../core/Component.js';
import { Router } from '../core/Router.js';
import { SoundEngine } from '../core/SoundEngine.js';
import type { PortfolioRepository } from '../data/PortfolioRepository.js';
import { createResilientImage } from '../components/ResilientImage.js';

/**
 * Index page displaying industry and research experience rows.
 */
export class ExperiencePage extends Component<HTMLElement> {
  public constructor(
    private readonly repository: PortfolioRepository,
    private readonly router: Router,
    private readonly sound: SoundEngine
  ) {
    super();
  }

  protected override createView(): HTMLElement {
    const header = createElement('div', { className: 'page-header' }, [
      createElement('h1', { className: 'page-title', text: 'Experience' }),
    ]);

    const list = createElement('div', { className: 'entry-list' });

    for (const exp of this.repository.getExperiences()) {
      const mediaLink = createElement(
        'a',
        {
          className: 'entry-media-link',
          attrs: { 'aria-label': `Read details for ${exp.role} at ${exp.organization}` },
        },
        [
          createElement('div', { className: 'entry-media-frame' }, [
            createResilientImage({
              src: exp.image,
              alt: exp.imageAlt,
              id: exp.id,
            }),
          ]),
        ]
      );
      this.router.bindLink(mediaLink, exp.detailPath, () => this.sound.play('nav'));

      const titleLink = createElement('a', { text: exp.role });
      this.router.bindLink(titleLink, exp.detailPath, () => this.sound.play('nav'));

      const orgLink = createElement('a', {
        text: exp.organization,
        attrs: {
          href: exp.organizationUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      });

      const detailsLink = createElement('a', {
        className: 'entry-primary-link editorial-link',
        text: 'Read details →',
      });
      this.router.bindLink(detailsLink, exp.detailPath, () => this.sound.play('nav'));

      const row = createElement('article', { className: 'entry-row' }, [
        createElement('div', { className: 'entry-media' }, [mediaLink]),
        createElement('div', { className: 'entry-body' }, [
          createElement('h2', { className: 'entry-title' }, [titleLink]),
          createElement('p', { className: 'entry-meta' }, [
            orgLink,
            ' · ',
            createElement('span', { className: 'tabular-nums', text: exp.period }),
            ' · ',
            exp.location,
          ]),
          createElement('p', {
            className: 'entry-summary prose-justify',
            text: exp.summary,
          }),
          createElement('div', { className: 'entry-actions' }, [
            detailsLink,
            createElement('span', {
              className: 'entry-metric-note tabular-nums',
              text: exp.outcomeText,
            }),
          ]),
        ]),
      ]);

      list.appendChild(row);
    }

    const container = createElement('div', { className: 'container' }, [header, list]);
    return createElement('section', { className: 'page-section page-enter' }, [container]);
  }
}
