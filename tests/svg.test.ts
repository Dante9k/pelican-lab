// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { extractSvg } from '../src/lib/svg';
import { pelicanSvg } from '../src/lib/demo';

describe('untrusted SVG handling', () => {
  it('preserves safe class styles, inline presentation and local use references', () => {
    const output = extractSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><style>.wheel{fill:none;stroke:#123;stroke-width:4}</style><defs><path id="wing" d="M0 0L10 10"/></defs><circle class="wheel" r="10" style="opacity:.8;fill:url(#paint);background-image:url(https://bad.invalid)"/><use href="#wing"/><use href="https://bad.invalid/a"/></svg>',
    );
    expect(output).toContain('stroke:#123');
    expect(output).toContain('opacity:.8');
    expect(output).toContain('href="#wing"');
    expect(output).not.toContain('bad.invalid');
  });
  it('accepts nested SVG elements', () => {
    expect(
      extractSvg(
        '<svg xmlns="http://www.w3.org/2000/svg"><svg x="10"><circle r="5"/></svg><path d="M0 0L20 20"/></svg>',
      ),
    ).toContain('<path');
  });
  it('extracts an SVG from markdown and preserves valid drawing', () => {
    expect(extractSvg(`Here is your drawing:\n\`\`\`svg\n${pelicanSvg()}\n\`\`\``)).toContain(
      '<path',
    );
  });
  it('rejects malformed, empty and non-SVG output', () => {
    for (const value of [
      'hello',
      '<svg><path></svg>',
      '<svg></svg>',
      '<svg><script>alert(1)</script></svg>',
    ])
      expect(extractSvg(value)).toBeUndefined();
  });
  it('removes executable markup and external resources', () => {
    const output = extractSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script><foreignObject><p>unsafe</p></foreignObject><image href="https://tracker.invalid/a"/><style>@import url(https://tracker.invalid/x)</style><rect width="10" height="10" onclick="alert(1)" style="fill:url(https://tracker.invalid/x)"/><path fill="url(https://tracker.invalid/x)" d="M0 0L10 10"/></svg>',
    );
    expect(output).toContain('<rect');
    expect(output).not.toMatch(/script|onload|onclick|foreignObject|tracker|<style|<image/);
  });
});
