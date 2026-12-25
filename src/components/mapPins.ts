import type { EvaluatedStation } from '../types/fuel';
import { formatPriceNum, type Language } from '../i18n/translations';
import { BRAND_LOGO_MAP } from './BrandIcons';

interface PinState {
  selected: boolean;
  hovered: boolean;
  hideSuspicious: boolean;
  lang: Language;
}

function pinLabel(item: EvaluatedStation, lang: Language): string {
  const fi = lang === 'fi';
  if (!item.hasPrice) {
    return `${item.station.name}, ${fi ? 'ei ilmoitettua hintaa' : 'no price reported yet'}`;
  }
  const price = `${formatPriceNum(item.effectivePrice, lang)} ${fi ? 'euroa litralta' : 'euros per liter'}`;
  const suspicious =
    item.antiTroll.status === 'suspected_troll' ? (fi ? ', epäilyttävä hinta' : ', suspicious price') : '';
  return `${item.station.name}, ${price}${suspicious}`;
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
  else if (item.isBestDeal) classes.push('bt-pin--best');
  if (state.selected) classes.push('bt-pin--selected');
  else if (state.hovered) classes.push('bt-pin--hovered');
  btn.className = classes.join(' ');
  btn.setAttribute('aria-label', pinLabel(item, state.lang));

  const logoInfo = BRAND_LOGO_MAP[item.station.brand];
  const logoWrap = document.createElement('span');
  logoWrap.className = 'bt-pin__logo';
  logoWrap.style.backgroundColor = logoInfo.bg ?? '#FFFFFF';
  const logoImg = document.createElement('img');
  logoImg.src = logoInfo.src;
  logoImg.alt = '';
  logoImg.decoding = 'async';
  logoWrap.appendChild(logoImg);

  const priceSpan = document.createElement('span');
  if (!item.hasPrice) {
    priceSpan.textContent = '—';
    priceSpan.style.opacity = '0.55';
  } else if (suspected) {
    priceSpan.textContent = state.hideSuspicious ? '?' : `! ${formatPriceNum(item.pumpPrice, state.lang)}`;
  } else {
    priceSpan.textContent = formatPriceNum(item.effectivePrice, state.lang);
  }

  btn.append(logoWrap, priceSpan);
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
