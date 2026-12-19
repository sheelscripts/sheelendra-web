import { Component, createElement } from '../core/Component.js';
import type { ProfileData } from '../data/PortfolioRepository.js';

/**
 * Minimal persistent footer displaying copyright and direct email contact.
 */
export class Footer extends Component<HTMLElement> {
  public constructor(private readonly profile: ProfileData) {
    super();
  }

  protected override createView(): HTMLElement {
    const year = new Date().getFullYear();

    const copy = createElement('p', {
      text: `© ${year} ${this.profile.name}`,
    });

    const emailLink = createElement('a', {
      className: 'footer-email',
      text: this.profile.email,
      attrs: { href: `mailto:${this.profile.email}` },
    });

    const inner = createElement('div', { className: 'container footer-inner' }, [
      copy,
      emailLink,
    ]);

    return createElement('footer', { className: 'site-footer' }, [inner]);
  }
}
