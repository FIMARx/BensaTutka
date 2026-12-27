// Runs inside the page: finds what a thumb can't hit, what is cut off and what is too small.
(() => {
  const MAP = '.maplibregl-map,.bt-raster';
  const SMALLEST_TEXT = 12;
  const SMALLEST_FIELD = 16;
  /** A touch area is at least 44 px, so 21 px to each side of its middle still belong to it. */
  const REACH = 21;

  const name = (element) =>
    `${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') || element.innerText || element.placeholder || element.id || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 30)}"`;
  const isVisible = (element) => {
    const box = element.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && getComputedStyle(element).visibility === 'visible';
  };
  /** An open dialog covers everything else. */
  const scope = () => document.querySelector('dialog[open]') ?? document.body;
  const all = (selector) => [...scope().querySelectorAll(selector)].filter((e) => !e.closest(MAP) && !e.closest('[aria-hidden="true"]'));

  function sidewaysScroll() {
    const found = [];
    const page = document.scrollingElement;
    if (page.scrollWidth > innerWidth) found.push(`the page is ${page.scrollWidth} px wide`);
    for (const e of all('*')) {
      if (!/auto|scroll/.test(getComputedStyle(e).overflowY) || !isVisible(e)) continue;
      if (e.scrollWidth > e.clientWidth + 1 && !e.closest('[data-scroll-x]') && e.tagName !== 'TEXTAREA') {
        found.push(`a list scrolls sideways: ${e.scrollWidth} in ${e.clientWidth} px, ${String(e.className).slice(0, 50)}`);
      }
    }
    return found;
  }

  function touchAreas() {
    const found = [];
    for (const e of all('button,a[href],select,textarea,input,[role="button"],summary')) {
      if (e.disabled) continue;
      // A hidden checkbox is hit through its label
      const label = e.labels?.[0] ?? e.closest('label');
      const target = isVisible(e) ? e : label;
      if (!target || !isVisible(target)) continue;
      // A link inside a sentence is as high as its line
      if (e.tagName === 'A' && getComputedStyle(e).display === 'inline') continue;
      target.scrollIntoView({ block: 'center', inline: 'center' });
      const box = target.getBoundingClientRect();
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      const belongs = (px, py) => {
        const hit = document.elementFromPoint(px, py);
        if (!hit) return false;
        const hitLabel = hit.closest('label');
        return target.contains(hit) || e.contains(hit) || (hitLabel !== null && (hitLabel === label || hitLabel.contains(e)));
      };
      const size = `${Math.round(box.width)}x${Math.round(box.height)}`;
      if (!belongs(x, y)) found.push(`${name(e)} ${size} is covered`);
      else if (!belongs(x - REACH, y) || !belongs(x + REACH, y) || !belongs(x, y - REACH) || !belongs(x, y + REACH)) {
        found.push(`${name(e)} ${size} touch area`);
      }
    }
    return found;
  }

  function texts() {
    const found = [];
    const walker = document.createTreeWalker(scope(), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.data.trim();
      const e = walker.currentNode.parentElement;
      if (!text || !isVisible(e) || e.closest(`${MAP},script,style,.visually-hidden`)) continue;
      const size = parseFloat(getComputedStyle(e).fontSize);
      if (size < SMALLEST_TEXT) found.push(`text ${size} px: ${text.slice(0, 30)}`);
    }
    for (const e of all('input,select,textarea')) {
      const size = parseFloat(getComputedStyle(e).fontSize);
      const isTyped = e.tagName !== 'INPUT' || !/checkbox|radio|range|file|hidden/.test(e.type);
      if (isTyped && isVisible(e) && size < SMALLEST_FIELD) found.push(`field ${size} px: ${name(e)}`);
    }
    return found;
  }

  function cutTexts() {
    const found = [];
    for (const e of all('*')) {
      if (!e.innerText?.trim() || !isVisible(e) || e.closest('[data-may-cut]')) continue;
      const style = getComputedStyle(e);
      const isCut =
        (style.textOverflow === 'ellipsis' && style.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) ||
        (style.webkitLineClamp !== 'none' && e.scrollHeight > e.clientHeight + 1);
      if (isCut) found.push(`cut: ${e.innerText.replace(/\s+/g, ' ').slice(0, 40)}`);
    }
    // Text that sticks out of the screen without being marked as cut
    for (const e of all('button,h1,h2,h3,p,label,span')) {
      if (e.closest('[data-scroll-x]') || !e.innerText?.trim() || !isVisible(e)) continue;
      const box = e.getBoundingClientRect();
      if (box.right > innerWidth + 1 || box.left < -1) found.push(`outside the screen: ${name(e)}`);
    }
    return found;
  }

  function ghostScrollbars() {
    const found = [];
    for (const e of all('textarea')) {
      if (!isVisible(e) || e.value.trim().length > 0) continue;
      const oy = getComputedStyle(e).overflowY;
      if (/auto|scroll/.test(oy) && e.scrollHeight > e.clientHeight + 1) {
        found.push(`empty ${name(e)} shows a vertical scrollbar (${e.scrollHeight} in ${e.clientHeight} px)`);
      }
    }
    return found;
  }

  function accessibility() {
    const found = [];
    for (const e of all('button')) {
      if (!isVisible(e)) continue;
      const text = (e.innerText || '').trim();
      const aria = (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || '').trim();
      if (!text && !aria) {
        found.push(`unlabeled icon button (class="${String(e.className).slice(0, 40)}")`);
      }
    }
    for (const e of all('input,textarea,select')) {
      if (!isVisible(e) || (e.tagName === 'INPUT' && e.type === 'hidden')) continue;
      const hasLabel =
        Boolean(e.labels?.length) ||
        Boolean(e.getAttribute('aria-label')) ||
        Boolean(e.getAttribute('aria-labelledby')) ||
        Boolean(e.closest('label'));
      if (!hasLabel) found.push(`unlabeled field: ${name(e)}`);
    }
    for (const img of all('img')) {
      if (!isVisible(img)) continue;
      if (!img.hasAttribute('alt')) found.push(`image missing alt: ${String(img.getAttribute('src') || '').slice(0, 40)}`);
      if (img.complete && img.naturalWidth === 0) {
        found.push(`broken image: ${String(img.getAttribute('src') || '').slice(0, 60)}`);
      }
    }
    return found;
  }

  window.checkLayout = () => [
    ...new Set([...sidewaysScroll(), ...ghostScrollbars(), ...accessibility(), ...touchAreas(), ...texts(), ...cutTexts()]),
  ];
})();
