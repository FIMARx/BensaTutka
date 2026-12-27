import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const tsxFiles = readdirSync('src', { recursive: true })
  .map(String)
  .filter((name) => name.endsWith('.tsx'));

const styleAndTsxFiles = readdirSync('src', { recursive: true })
  .map(String)
  .filter((name) => /\.(tsx|css)$/.test(name));

describe('UI/UX & accessibility static guardrails', () => {
  it('never uses transition-all (explicit transition properties only)', () => {
    const hits = styleAndTsxFiles.flatMap((name) =>
      readFileSync(join('src', name), 'utf8')
        .split('\n')
        .flatMap((line, i) => (/\btransition-all\b/.test(line) ? [`${name}:${i + 1}`] : []))
    );
    expect(hits).toEqual([]);
  });

  it('never uses focus:outline-none without a visible focus-visible:ring replacement', () => {
    const hits = tsxFiles.flatMap((name) => {
      const lines = readFileSync(join('src', name), 'utf8').split('\n');
      const bad = [];
      for (let i = 0; i < lines.length; i++) {
        if (!lines[i].includes('focus:outline-none')) continue;
        // Check a 3-line window in case className wraps across adjacent lines
        const snippet = lines.slice(Math.max(0, i - 1), Math.min(lines.length, i + 2)).join(' ');
        if (!/focus-visible:ring|focus:ring/.test(snippet)) {
          bad.push(`${name}:${i + 1}`);
        }
      }
      return bad;
    });
    expect(hits).toEqual([]);
  });

  it('never attaches onClick directly to non-semantic <div> or <span> elements', () => {
    const hits = tsxFiles.flatMap((name) => {
      const text = readFileSync(join('src', name), 'utf8');
      const matches = [...text.matchAll(/<(div|span)\b[^>]*\bonClick\s*=/g)];
      return matches.map((m) => {
        const line = text.slice(0, m.index).split('\n').length;
        return `${name}:${line} <${m[1]} onClick>`;
      });
    });
    expect(hits).toEqual([]);
  });

  it('every <img> tag declares alt, width, and height to prevent CLS and a11y bugs', () => {
    const hits = tsxFiles.flatMap((name) => {
      const text = readFileSync(join('src', name), 'utf8');
      const bad = [];
      for (const m of text.matchAll(/<img\b([\s\S]*?)\/?>/g)) {
        const attrs = m[1];
        const line = text.slice(0, m.index).split('\n').length;
        const missing = [];
        if (!/\balt\s*=/.test(attrs)) missing.push('alt');
        if (!/\bwidth\s*=/.test(attrs)) missing.push('width');
        if (!/\bheight\s*=/.test(attrs)) missing.push('height');
        if (missing.length > 0) bad.push(`${name}:${line} missing ${missing.join(', ')}`);
      }
      return bad;
    });
    expect(hits).toEqual([]);
  });

  it('index.html allows pinch-zoom and keeps core SEO metadata', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).not.toMatch(/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?\b/i);
    expect(html).toMatch(/<meta\s+name="viewport"/i);
    expect(html).toMatch(/<meta\s+name="description"/i);
    expect(html).toMatch(/<link\s+rel="canonical"/i);
    expect(html).toMatch(/<link\s+rel="manifest"/i);
  });

  it('src/styles/index.css keeps a global prefers-reduced-motion media query', () => {
    const css = readFileSync('src/styles/index.css', 'utf8');
    expect(css).toMatch(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);
  });
});
