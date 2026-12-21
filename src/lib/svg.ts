import DOMPurify from 'dompurify';

const presentationProperties = new Set([
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-miterlimit',
  'opacity',
  'color',
  'background-color',
  'display',
  'visibility',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'letter-spacing',
  'word-spacing',
  'stop-color',
  'stop-opacity',
  'vector-effect',
  'paint-order',
  'shape-rendering',
  'clip-path',
  'mask',
  'filter',
  'transform',
  'transform-origin',
]);

function safeValue(value: string): boolean {
  if (/[\\@<>]|\/\*|expression\s*\(/i.test(value)) return false;
  const withoutFragments = value.replace(/url\(\s*['"]?#[\w-]+['"]?\s*\)/gi, '');
  return !/url\s*\(/i.test(withoutFragments);
}

function cleanDeclarations(css: string): string {
  return css
    .split(';')
    .flatMap((declaration) => {
      const colon = declaration.indexOf(':');
      if (colon < 0) return [];
      const name = declaration.slice(0, colon).trim().toLowerCase();
      const value = declaration.slice(colon + 1).trim();
      return presentationProperties.has(name) && safeValue(value) && !/[{}]/.test(value)
        ? [`${name}:${value}`]
        : [];
    })
    .join(';');
}

function cleanStylesheet(css: string): string {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/[\\@<>]/.test(source)) return '';
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .flatMap(([, selector, declarations]) => {
      if (!/^[\w#.,\s>+~*:-]+$/.test(selector)) return [];
      const clean = cleanDeclarations(declarations);
      return clean ? [`${selector}{${clean}}`] : [];
    })
    .join('\n');
}

function findSvg(output: string): string | undefined {
  let depth = 0,
    start = -1;
  for (const match of output.matchAll(
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\/?svg\b[^>]*>/gi,
  )) {
    if (match[0].startsWith('<!')) continue;
    if (start < 0 && !match[0].startsWith('</')) start = match.index;
    if (start < 0) continue;
    if (match[0].startsWith('</')) depth--;
    else if (!match[0].endsWith('/>')) depth++;
    if (depth === 0) return output.slice(start, match.index + match[0].length);
  }
  return undefined;
}

/** Never mount model-generated markup into the application DOM. */
export function extractSvg(output: string): string | undefined {
  const markup = findSvg(output);
  if (!markup || markup.length > 1_000_000) return undefined;
  const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
  if (parsed.querySelector('parsererror') || parsed.documentElement.localName !== 'svg')
    return undefined;
  const cleaned = DOMPurify.sanitize(markup, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: [
      'foreignObject',
      'script',
      'image',
      'a',
      'animate',
      'animateMotion',
      'animateTransform',
      'set',
      'feImage',
    ],
    ADD_TAGS: ['style', 'use'],
  });
  const svg = new DOMParser().parseFromString(cleaned, 'image/svg+xml');
  if (svg.querySelector('parsererror')) return undefined;
  const root = svg.documentElement;
  if (
    root.localName !== 'svg' ||
    !root.querySelector('path,rect,circle,ellipse,line,polyline,polygon,text,use')
  )
    return undefined;
  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  for (const node of [root, ...root.querySelectorAll('*')]) {
    if (node.localName === 'style') {
      const css = cleanStylesheet(node.textContent || '');
      if (css) node.textContent = css;
      else node.remove();
      continue;
    }
    for (const attr of [...node.attributes]) {
      if (attr.name === 'style') {
        const css = cleanDeclarations(attr.value);
        if (css) node.setAttribute('style', css);
        else node.removeAttribute('style');
      } else if (['href', 'xlink:href'].includes(attr.name)) {
        if (!/^#[\w-]+$/.test(attr.value)) node.removeAttribute(attr.name);
      } else if (!safeValue(attr.value)) node.removeAttribute(attr.name);
    }
  }
  return new XMLSerializer().serializeToString(root);
}
export const svgDataUrl = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
