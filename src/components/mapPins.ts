import { isCngOnlyStation, type EvaluatedStation } from '../types/fuel';
import { shortAge, type PriceLevel } from '../engine/priceLevel';
import { formatPriceNum, type Language } from '../i18n/translations';
import { getStationLogo } from './BrandIcons';

interface PinState {
  selected: boolean;
  hovered: boolean;
  hideSuspicious: boolean;
  lang: Language;
  level: PriceLevel;
  /** Whether the pin has room for the age of its price */
  showAge: boolean;
}

/** From this zoom on the pins stand far enough apart for the age. */
export const AGE_MIN_ZOOM = 13;

/** The levels differ by sign and outline too, not only by colour. */
const SIGNS: Partial<Record<PriceLevel, string>> = { best: '★', high: '▲' };

const LEVEL_WORDS: Record<PriceLevel, Record<Language, string>> = {
  best: { fi: 'paras valinta', en: 'best choice' },
  low: { fi: 'halpa tällä alueella', en: 'cheap for this area' },
  normal: { fi: '', en: '' },
  high: { fi: 'kallis tällä alueella', en: 'expensive for this area' },
  old: { fi: 'vanha hinta', en: 'old price' },
  none: { fi: 'vanhentunut hinta', en: 'outdated price' },
};

function pinLabel(item: EvaluatedStation, { lang, level }: PinState): string {
  const fi = lang === 'fi';
  if (!item.hasPrice) {
    return `${item.station.name}, ${fi ? 'ei ilmoitettua hintaa' : 'no price reported yet'}`;
  }
  const price = `${formatPriceNum(item.effectivePrice, lang)} ${
    item.fuelType === 'EV'
      ? fi
        ? 'euroa kilowattitunnilta'
        : 'euros per kilowatt-hour'
      : fi
      ? 'euroa litralta'
      : 'euros per liter'
  }`;
  const suspicious =
    item.antiTroll.status === 'suspected_troll'
      ? fi
        ? ', epäilyttävä hinta'
        : ', suspicious price'
      : item.priceEntry?.status === 'disputed'
      ? item.fuelType === 'EV'
        ? fi
          ? ', tarkista hinta paikan päältä'
          : ', check price on site'
        : fi
        ? ', tarkista taulusta'
        : ', check the sign'
      : '';
  const words = suspicious ? '' : LEVEL_WORDS[level][lang];
  const checkedAt = item.priceEntry ? item.priceEntry.checkedAt ?? item.priceEntry.updatedAt : '';
  const age = checkedAt ? shortAge(checkedAt, Date.now(), lang) : '';
  const updated = age && (fi ? `tarkistettu ${age} sitten` : `checked ${age} ago`);
  return [`${item.station.name}, ${price}${suspicious}`, words, updated].filter(Boolean).join(', ');
}

/** The brand + price pill used by both the vector map and the lightweight map. */
export function createPinButton(
  item: EvaluatedStation,
  state: PinState,
  onSelect: () => void
): HTMLButtonElement {
  const suspected = item.hasPrice && item.antiTroll.status === 'suspected_troll';
  const btn = document.createElement('button');
  btn.type = 'button';

  const classes = ['bt-pin'];
  if (suspected) classes.push('bt-pin--troll');
  else if (item.hasPrice) classes.push(`bt-pin--${state.level}`);
  if (state.selected) classes.push('bt-pin--selected');
  else if (state.hovered) classes.push('bt-pin--hovered');
  btn.className = classes.join(' ');
  btn.setAttribute('aria-label', pinLabel(item, state));

  const logoInfo = getStationLogo(item.station.brand, item.station.name);
  const logoWrap = document.createElement('span');
  logoWrap.className = 'bt-pin__logo';
  if (logoInfo.src) {
    logoWrap.style.backgroundColor = logoInfo.bg ?? '#FFFFFF';
    if (logoInfo.pinFullBleed) logoWrap.style.padding = '0';
    const logoImg = document.createElement('img');
    logoImg.src = logoInfo.src;
    logoImg.alt = '';
    logoImg.decoding = 'async';
    logoWrap.appendChild(logoImg);
  } else {
    const isGas = isCngOnlyStation(item.station);
    logoWrap.style.backgroundColor = isGas ? '#0EA5E9' : '#FF6B1A';
    logoWrap.innerHTML =
      '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17"/><path d="M3 10h12"/><path d="M15 7h2a2 2 0 0 1 2 2v6a2 2 0 0 0 2 2v0a2 2 0 0 0 2-2V9.8a2 2 0 0 0-.6-1.4L19 5"/>' +
      '</svg>';
  }

  const priceSpan = document.createElement('span');
  if (!item.hasPrice || (state.level === 'none' && !suspected)) {
    priceSpan.textContent = '—';
    priceSpan.style.opacity = '0.55';
  } else if (suspected) {
    priceSpan.textContent = state.hideSuspicious ? '?' : `! ${formatPriceNum(item.pumpPrice, state.lang)}`;
  } else {
    const sign = SIGNS[state.level];
    priceSpan.textContent = `${sign ? `${sign} ` : ''}${formatPriceNum(item.effectivePrice, state.lang)}`;
  }

  btn.append(logoWrap, priceSpan);
  if (state.showAge && item.priceEntry && state.level !== 'none') {
    const age = document.createElement('span');
    age.className = 'bt-pin__age';
    age.textContent = shortAge(
      item.priceEntry.checkedAt ?? item.priceEntry.updatedAt,
      Date.now(),
      state.lang
    );
    btn.append(age);
  }
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onSelect();
  });
  return btn;
}

/** Round A / B marker for the two ends of a route. */
export function createRouteEndpoint(label: 'A' | 'B'): HTMLDivElement {
  const el = document.createElement('div');
  el.className = `bt-route-end bt-route-end--${label.toLowerCase()}`;
  el.textContent = label;
  return el;
}
