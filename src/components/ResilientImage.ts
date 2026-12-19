import { createElement } from '../core/Component.js';

export interface ResilientImageOptions {
  src: string;
  alt: string;
  id?: string;
  eager?: boolean;
}

/**
 * Builds an image element with smooth reveal on load and a styled fallback
 * label if an asset fails to load.
 */
export function createResilientImage(options: ResilientImageOptions): HTMLImageElement {
  const classes = ['media-img'];

  if (options.id === 'stm32') {
    classes.push('media-img--stm32');
  } else if (options.id === 'rovexa') {
    classes.push('media-img--rovexa');
  } else if (options.id === 'inmas-drdo' || options.id === 'acm-chapter' || options.id === 'tedx') {
    classes.push('media-img--top');
  }

  const img = createElement('img', {
    className: classes.join(' '),
    attrs: {
      alt: options.alt,
      referrerpolicy: 'no-referrer',
      loading: 'eager',
      decoding: options.eager ? 'sync' : 'async',
      'data-loaded': 'false',
    },
  });

  const markLoaded = (): void => {
    img.dataset.loaded = 'true';
  };

  img.addEventListener('load', markLoaded, { once: true });
  img.src = options.src;

  if (img.complete && img.naturalWidth > 0) {
    markLoaded();
  }

  img.addEventListener(
    'error',
    () => {
      const parent = img.parentElement;
      if (!parent) {
        return;
      }

      const fallback = createElement('div', {
        className: 'media-fallback',
        text: options.alt,
        attrs: { role: 'img', 'aria-label': options.alt },
      });

      parent.replaceChild(fallback, img);
    },
    { once: true }
  );

  return img;
}
