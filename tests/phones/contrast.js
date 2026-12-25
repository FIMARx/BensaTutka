// Runs inside the page, also in Safari 15.4: no checkVisibility(), nothing newer than 2021.
(() => {
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });

  /** Any CSS colour as [red, green, blue, opacity]. The browser itself does the reading. */
  const read = (colour) => {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = '#000';
    pen.fillStyle = colour;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const layer = (top, below) =>
    [0, 1, 2].map((i) => top[i] * top[3] + below[i] * (1 - top[3])).concat(1);
  const brightness = (colour) => {
    const [r, g, b] = colour.slice(0, 3).map((v) => {
      const part = v / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const hex = (colour) =>
    '#' + colour.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();

  /** What the browser paints behind a page without a colour of its own. */
  const paper = () => {
    const scheme = getComputedStyle(document.documentElement).colorScheme;
    const phoneIsDark = matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = scheme === 'dark' || (scheme.includes('dark') && phoneIsDark);
    return isDark ? [18, 18, 18, 1] : [255, 255, 255, 1];
  };

  /** The colour behind an element, or null when there is a picture or gradient. */
  const behind = (element) => {
    const layers = [];
    for (let e = element; e; e = e.parentElement) {
      const style = getComputedStyle(e);
      if (style.backgroundImage !== 'none') return null;
      const colour = read(style.backgroundColor);
      if (colour[3] > 0) layers.push(colour);
      if (colour[3] > 0.99) break;
    }
    return layers.reduceRight((below, top) => layer(top, below), paper());
  };

  const isShown = (element) => {
    const box = element.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) return false;
    if (getComputedStyle(element).visibility !== 'visible') return false;
    for (let e = element; e; e = e.parentElement) {
      if (Number(getComputedStyle(e).opacity) < 0.1) return false;
    }
    return true;
  };

  /** Large text may be paler: from 24 px, or bold from 18.66 px. */
  const isLarge = (element) => {
    const { fontSize, fontWeight } = getComputedStyle(element);
    return parseFloat(fontSize) >= (Number(fontWeight) >= 700 ? 18.66 : 24);
  };

  const SKIP = 'script,style,.maplibregl-map,.bt-raster,.visually-hidden,[aria-hidden="true"],:disabled';

  /** Every visible text on the page with its contrast, or only the ones that are in `only`. */
  const texts = (only) => {
    const found = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.data.trim();
      const element = walker.currentNode.parentElement;
      if (!text || (only && !only.includes(text))) continue;
      if (element.closest(SKIP) || !isShown(element)) continue;
      const back = behind(element);
      if (!back) continue;
      const front = layer(read(getComputedStyle(element).color), back);
      const [light, dark] = [brightness(front), brightness(back)].sort((a, b) => b - a);
      found.push({
        contrast: (light + 0.05) / (dark + 0.05),
        isLarge: isLarge(element),
        line: `${hex(front)} on ${hex(back)}: ${text.slice(0, 40)}`,
      });
    }
    return found;
  };

  window.countTexts = (only) => texts(only).length;
  /** "3.7 #D94E0A on #F1F1EE: Helsinki" for every text under the limit; two thirds do for large text. */
  window.lowContrast = (limit, only) => [
    ...new Set(
      texts(only)
        .filter((t) => t.contrast < (t.isLarge ? (limit * 2) / 3 : limit))
        .map((t) => `${t.contrast.toFixed(1)} ${t.line}`)
    ),
  ];
  window.pageBrightness = () => brightness(behind(document.body) ?? paper());
})();
