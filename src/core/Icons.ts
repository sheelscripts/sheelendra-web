const SVG_NS = 'http://www.w3.org/2000/svg';

interface IconOptions {
  size?: number;
  strokeWidth?: number;
  filled?: boolean;
  className?: string;
}

/**
 * Factory class producing crisp inline SVG icons with zero external icon libraries.
 */
export class Icons {
  private static createSvg(
    innerMarkup: string,
    options: IconOptions = {}
  ): SVGSVGElement {
    const size = options.size ?? 16;
    const strokeWidth = options.strokeWidth ?? 1.65;
    const filled = options.filled ?? false;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', options.className ? `icon ${options.className}` : 'icon');

    if (filled) {
      svg.setAttribute('fill', 'currentColor');
    } else {
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', String(strokeWidth));
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
    }

    svg.innerHTML = innerMarkup;
    return svg;
  }

  public static arrowLeft(size = 14): SVGSVGElement {
    return Icons.createSvg('<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>', { size, strokeWidth: 1.6 });
  }

  public static arrowRight(size = 14): SVGSVGElement {
    return Icons.createSvg('<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>', { size, strokeWidth: 1.6 });
  }

  public static arrowUpRight(size = 14): SVGSVGElement {
    return Icons.createSvg('<path d="M7 7h10v10"/><path d="M7 17 17 7"/>', { size, strokeWidth: 1.6 });
  }

  public static mail(): SVGSVGElement {
    return Icons.createSvg(
      '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
      { size: 19, strokeWidth: 1.65 }
    );
  }

  public static check(): SVGSVGElement {
    return Icons.createSvg('<path d="M20 6 9 17l-5-5"/>', { size: 19, strokeWidth: 1.85 });
  }

  public static fileText(): SVGSVGElement {
    return Icons.createSvg(
      '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
      { size: 19, strokeWidth: 1.65 }
    );
  }

  public static sun(): SVGSVGElement {
    return Icons.createSvg(
      '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
      { size: 14, strokeWidth: 1.6 }
    );
  }

  public static moon(): SVGSVGElement {
    return Icons.createSvg(
      '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
      { size: 14, strokeWidth: 1.6 }
    );
  }

  public static menu(): SVGSVGElement {
    return Icons.createSvg(
      '<line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/>',
      { size: 20, strokeWidth: 1.5 }
    );
  }

  public static close(): SVGSVGElement {
    return Icons.createSvg(
      '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
      { size: 20, strokeWidth: 1.5 }
    );
  }

  public static github(): SVGSVGElement {
    return Icons.createSvg(
      '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65S8.93 17.38 9 18v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>',
      { size: 19, strokeWidth: 1.65 }
    );
  }

  public static linkedin(): SVGSVGElement {
    return Icons.createSvg(
      '<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z"/><rect width="4" height="12" x="2" y="9"/><circle cx="4" cy="4" r="2"/>',
      { size: 19, strokeWidth: 1.65 }
    );
  }

  public static x(): SVGSVGElement {
    return Icons.createSvg(
      '<path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>',
      { size: 17, filled: true }
    );
  }
}
