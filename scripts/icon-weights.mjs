// Every Phosphor icon carries six drawings. The app uses four of them, so the build drops the rest.

export const UNUSED_WEIGHTS = ['thin', 'light'];

/** Where the bracket at `start` closes. Texts are skipped, they may contain brackets. */
function closingBracket(source, start) {
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    if (source[i] === '"') {
      i = source.indexOf('"', i + 1);
      if (i < 0) return -1;
    } else if (source[i] === '[') depth++;
    else if (source[i] === ']' && --depth === 0) return i;
  }
  return -1;
}

/** Takes `["thin", …]` out of the list of drawings in one icon file. */
export function dropIconWeights(source, weights) {
  let result = source;
  for (const weight of weights) {
    const entry = new RegExp(`\\[\\s*"${weight}",`).exec(result);
    const end = entry ? closingBracket(result, entry.index) : -1;
    if (!entry || end < 0) throw new Error(`No "${weight}" drawing found in this icon file.`);
    const rest = result.slice(end + 1).replace(/^\s*,/, '');
    result = result.slice(0, entry.index) + rest;
  }
  return result;
}
