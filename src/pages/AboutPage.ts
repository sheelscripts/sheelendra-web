import { Component, createElement } from '../core/Component.js';
import type { AcademicRecord, PortfolioRepository } from '../data/PortfolioRepository.js';
import { createResilientImage } from '../components/ResilientImage.js';

/**
 * About page highlighting academics, campus leadership, and technical stack.
 */
export class AboutPage extends Component<HTMLElement> {
  public constructor(private readonly repository: PortfolioRepository) {
    super();
  }

  protected override createView(): HTMLElement {
    const header = createElement('div', { className: 'page-header' }, [
      createElement('h1', { className: 'page-title', text: 'About' }),
    ]);

    const academicsSection = createElement('div', { className: 'about-group' }, [
      createElement('h2', { className: 'section-label', text: 'Academics' }),
      createElement('div', { className: 'about-group-list' }, [
        this.createRecordRow(this.repository.getAcademicEntry()),
      ]),
    ]);

    const benchList = createElement('div', { className: 'about-group-list' });
    for (const entry of this.repository.getOffTheBenchEntries()) {
      benchList.appendChild(this.createRecordRow(entry));
    }

    const benchSection = createElement('div', { className: 'about-group' }, [
      createElement('h2', { className: 'section-label', text: 'Off the Bench' }),
      benchList,
    ]);

    const skillsList = createElement('dl', { className: 'skills-list' });
    for (const group of this.repository.getSkillGroups()) {
      skillsList.appendChild(
        createElement('div', { className: 'skills-row' }, [
          createElement('dt', { className: 'skills-domain', text: group.domain }),
          createElement('dd', { className: 'skills-items', text: group.items.join(' · ') }),
        ])
      );
    }

    const skillsSection = createElement('div', { className: 'skills-section' }, [
      createElement('h2', { className: 'section-label', text: 'Technical Stack' }),
      skillsList,
    ]);

    const container = createElement('div', { className: 'container' }, [
      header,
      academicsSection,
      benchSection,
      skillsSection,
    ]);

    return createElement('section', { className: 'page-section page-enter' }, [container]);
  }

  private createRecordRow(record: AcademicRecord): HTMLElement {
    const media = createElement('div', { className: 'entry-media' }, [
      createElement(
        'a',
        {
          className: 'entry-media-link',
          attrs: {
            href: record.organizationUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            'aria-label': `Visit ${record.organization}`,
          },
        },
        [
          createElement('div', { className: 'entry-media-frame' }, [
            createResilientImage({
              src: record.image,
              alt: record.imageAlt,
              id: record.id,
            }),
          ]),
        ]
      ),
    ]);

    const orgLink = createElement('a', {
      text: record.organization,
      attrs: {
        href: record.organizationUrl,
        target: '_blank',
        rel: 'noopener noreferrer',
      },
    });

    const body = createElement('div', { className: 'entry-body' }, [
      createElement('h3', { className: 'entry-title', text: record.role }),
      createElement('p', { className: 'entry-meta' }, [
        orgLink,
        ' · ',
        createElement('span', { className: 'tabular-nums', text: record.period }),
      ]),
      createElement('p', {
        className: 'entry-summary prose-justify',
        text: record.description,
      }),
      createElement('p', {
        className: 'entry-footnote',
        text: record.detail,
      }),
    ]);

    return createElement('article', { className: 'entry-row' }, [media, body]);
  }
}
