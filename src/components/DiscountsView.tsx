import React, { useMemo } from 'react';
import {
  fuelShortLabel,
  type CarProfile,
  type EvaluatedStation,
  type LoyaltyWallet,
  type StationBrand,
} from '../types/fuel';
import { calculateAbcBonusCents, getEffectiveConsumption, nearbyLimitKm } from '../engine/fuelMath';
import { carTitle } from '../engine/garageForms';
import { formatDecimal, formatEur, formatPriceNum, type Language } from '../i18n/translations';
import { ChainBadge } from './BrandIcons';
import { ToggleSwitch } from './ToggleSwitch';

interface DiscountsViewProps {
  wallet: LoyaltyWallet;
  car: CarProfile;
  /** What the car's fuel usually costs; 0 when nobody has reported a price for it */
  usualPrice: number;
  nearbyEvaluated: EvaluatedStation[];
  lang: Language;
  onChangeWallet: (next: LoyaltyWallet) => void;
  onSelectStation: (stationId: string) => void;
}

const ANNUAL_KM_OPTIONS = [10_000, 18_000, 30_000] as const;

const EV_PROMO_OPERATORS = [
  'Lidl',
  'ABC-lataus',
  'K-Lataus',
  'Virta',
  'Recharge',
  'IONITY',
  'Tesla Supercharger',
  'Helen',
  'Neste Lataus',
  'St1 Lataus',
  'ALL',
] as const;

type ChainGroupKey = 'Neste' | 'St1' | 'ABC' | 'SEO';
const CHAIN_GROUPS: Array<{ key: ChainGroupKey; badgeBrand: StationBrand; label: string }> = [
  { key: 'Neste', badgeBrand: 'Neste', label: 'Neste' },
  { key: 'St1', badgeBrand: 'St1', label: 'St1' },
  { key: 'ABC', badgeBrand: 'ABC', label: 'ABC' },
  { key: 'SEO', badgeBrand: 'SEO', label: 'SEO' },
];

type PresetId = 's_group' | 'neste_plussa' | 'apps_only' | 'autoliitto';

function detectActivePreset(wallet: LoyaltyWallet): PresetId | null {
  const includeCashback = wallet.includeCashbackAndPoints !== false;
  if (
    includeCashback &&
    wallet.abcMobileEnabled &&
    !wallet.st1WayEnabled &&
    !wallet.nesteAppEnabled &&
    !wallet.kPlussaEnabled &&
    !wallet.seoCardEnabled
  ) {
    return 's_group';
  }
  if (
    includeCashback &&
    wallet.nesteAppEnabled &&
    wallet.kPlussaEnabled &&
    !wallet.st1WayEnabled &&
    !wallet.abcMobileEnabled &&
    !wallet.seoCardEnabled
  ) {
    return 'neste_plussa';
  }
  if (
    !includeCashback &&
    wallet.st1WayEnabled &&
    wallet.nesteAppEnabled &&
    !wallet.abcMobileEnabled &&
    !wallet.kPlussaEnabled &&
    !wallet.seoCardEnabled
  ) {
    return 'apps_only';
  }
  if (
    includeCashback &&
    wallet.nesteAppEnabled &&
    wallet.st1WayEnabled &&
    wallet.kPlussaEnabled &&
    wallet.abcMobileEnabled
  ) {
    return 'autoliitto';
  }
  return null;
}

export const DiscountsView: React.FC<DiscountsViewProps> = ({
  wallet,
  car,
  usualPrice,
  nearbyEvaluated,
  lang,
  onChangeWallet,
  onSelectStation,
}) => {
  const fi = lang === 'fi';
  const isEv = car.fuelType === 'EV';
  const centsUnit = isEv ? (fi ? 'snt/kWh' : 'c/kWh') : fi ? 'snt/L' : 'c/L';
  const priceUnit = isEv ? '€/kWh' : '€/L';
  const unitShort = isEv ? 'kWh' : 'L';
  const includeCashback = wallet.includeCashbackAndPoints !== false;
  const annualKm = wallet.annualKm || 18_000;
  const annualLiters = Math.round((annualKm / 100) * getEffectiveConsumption(car));

  const basePrice = usualPrice > 0 ? usualPrice : isEv ? 0.3 : 1.8;
  const abcBreakdown = isEv
    ? (() => {
        const sPct = Math.max(0, Math.min(5, wallet.sBonusPercent));
        const tankkausCents = Number((basePrice * sPct).toFixed(2));
        const maksutapaCents = wallet.sMaksutapaetu ? Number((basePrice * 0.5).toFixed(2)) : 0;
        return {
          tankkausCents,
          maksutapaCents,
          totalCents: Number((tankkausCents + maksutapaCents).toFixed(2)),
        };
      })()
    : calculateAbcBonusCents(basePrice, wallet.sBonusPercent, wallet.sMaksutapaetu);

  const activeNesteCents = isEv
    ? 0
    : (wallet.nesteAppEnabled ? wallet.nesteCentsPerLiter : 0) +
      (includeCashback && wallet.kPlussaEnabled ? wallet.kPlussaCentsPerLiter : 0);
  const activeAbcCents =
    includeCashback && wallet.abcMobileEnabled ? abcBreakdown.totalCents : 0;
  const activeSt1Cents = isEv ? 0 : wallet.st1WayEnabled ? wallet.st1WayCentsPerLiter : 0;
  const activeSeoCents = isEv ? 0 : wallet.seoCardEnabled ? wallet.seoCentsPerLiter : 0;
  const evPromoPct = Math.max(5, Math.min(50, Math.round(wallet.evPromoDiscountPercent ?? 30)));
  const evPromoOperator = wallet.evPromoOperator || 'Lidl';
  const evPromoLabel = (wallet.evPromoLabel ?? '').trim();
  const activeEvPromoCents =
    isEv && wallet.evPromoEnabled ? Number((basePrice * evPromoPct).toFixed(2)) : 0;

  const chainActiveCents: Record<ChainGroupKey, number> = {
    Neste: activeNesteCents,
    St1: activeSt1Cents,
    ABC: activeAbcCents,
    SEO: activeSeoCents,
  };

  const bestCardEntry = (
    [
      { label: 'St1 Way', cents: activeSt1Cents },
      { label: fi ? 'Neste + Plussa' : 'Neste + Plussa', cents: activeNesteCents, onlyWhenBoth: true },
      { label: 'Neste', cents: activeNesteCents },
      { label: 'ABC S-Bonus', cents: activeAbcCents },
      { label: 'SEO', cents: activeSeoCents },
      {
        label:
          evPromoLabel ||
          (evPromoOperator === 'ALL' ? (fi ? 'Kampanja' : 'EV promo') : evPromoOperator),
        cents: activeEvPromoCents,
      },
    ] as const
  )
    .filter((entry) =>
      'onlyWhenBoth' in entry
        ? wallet.nesteAppEnabled && includeCashback && wallet.kPlussaEnabled
        : true
    )
    .sort((a, b) => b.cents - a.cents)[0];

  const bestActiveCents = bestCardEntry?.cents ?? 0;
  const bestCardName = bestActiveCents > 0 ? bestCardEntry.label : null;
  const annualSavingsEur = (annualLiters * bestActiveCents) / 100;
  const perFillSavingsEur = (car.typicalFillLiters * bestActiveCents) / 100;

  const anyCardEnabled =
    wallet.st1WayEnabled ||
    wallet.nesteAppEnabled ||
    wallet.kPlussaEnabled ||
    wallet.abcMobileEnabled ||
    wallet.seoCardEnabled ||
    Boolean(wallet.evPromoEnabled);

  const activePreset = detectActivePreset(wallet);

  // Live "cheapest verified station near you per chain" scoreboard + smart what-if insight
  const chainComparison = useMemo(() => {
    const limitKm = nearbyLimitKm(nearbyEvaluated);
    const pool = nearbyEvaluated.filter(
      (e) => e.hasPrice && e.distanceKm <= limitKm && e.antiTroll.status !== 'suspected_troll'
    );

    const bestByGroup: Record<ChainGroupKey, EvaluatedStation | null> = {
      Neste: null,
      St1: null,
      ABC: null,
      SEO: null,
    };

    for (const item of pool) {
      if (item.station.brand === 'Other') continue;
      const key: ChainGroupKey =
        item.station.brand === 'Neste Express' ? 'Neste' : item.station.brand;
      const cur = bestByGroup[key];
      if (!cur || item.effectivePrice < cur.effectivePrice) {
        bestByGroup[key] = item;
      }
    }

    const ranked = (Object.entries(bestByGroup) as Array<[ChainGroupKey, EvaluatedStation | null]>)
      .filter((entry): entry is [ChainGroupKey, EvaluatedStation] => entry[1] !== null)
      .sort((a, b) => a[1].effectivePrice - b[1].effectivePrice);

    const lowestPrice = ranked.length > 0 ? ranked[0][1].effectivePrice : Number.POSITIVE_INFINITY;

    // Build an honest live insight from actual nearby prices
    let insight: string | null = null;
    if (ranked.length >= 1) {
      const [winnerKey, winner] = ranked[0];

      // Check if an unenabled loyalty card on a nearby priced chain would beat the current winner
      const whatIfCandidates: Array<{
        chain: ChainGroupKey;
        cardLabelFi: string;
        cardLabelEn: string;
        projectedPrice: number;
        gainCents: number;
      }> = [];

      const abcBest = bestByGroup.ABC;
      if (abcBest && !wallet.abcMobileEnabled && includeCashback) {
        const projected = isEv
          ? Math.max(0.05, Number((abcBest.pumpPrice * 0.96).toFixed(3)))
          : Math.max(0.5, abcBest.pumpPrice - 0.04);
        const gainCents = (winner.effectivePrice - projected) * 100;
        if (gainCents >= 0.3) {
          whatIfCandidates.push({
            chain: 'ABC',
            cardLabelFi: 'S-Bonuksella (4 %)',
            cardLabelEn: 'S-Bonus (4%)',
            projectedPrice: projected,
            gainCents,
          });
        }
      }

      const st1Best = bestByGroup.St1;
      if (!isEv && st1Best && !wallet.st1WayEnabled) {
        const projected = Math.max(0.5, st1Best.pumpPrice - 0.02);
        const gainCents = (winner.effectivePrice - projected) * 100;
        if (gainCents >= 0.3) {
          whatIfCandidates.push({
            chain: 'St1',
            cardLabelFi: 'St1 Way -sovelluksella (-2 snt)',
            cardLabelEn: 'St1 Way (-2 c)',
            projectedPrice: projected,
            gainCents,
          });
        }
      }

      const nesteBest = bestByGroup.Neste;
      if (!isEv && nesteBest && !wallet.nesteAppEnabled) {
        const projected = Math.max(0.5, nesteBest.pumpPrice - 0.025);
        const gainCents = (winner.effectivePrice - projected) * 100;
        if (gainCents >= 0.3) {
          whatIfCandidates.push({
            chain: 'Neste',
            cardLabelFi: 'Neste-sovelluksella (-2,5 snt)',
            cardLabelEn: 'Neste App (-2.5 c)',
            projectedPrice: projected,
            gainCents,
          });
        }
      }

      whatIfCandidates.sort((a, b) => b.gainCents - a.gainCents);
      const topTip = whatIfCandidates[0];
      if (topTip) {
        insight = fi
          ? `${topTip.cardLabelFi} ${topTip.chain} laskisi hintaan ${formatPriceNum(topTip.projectedPrice, lang)} ${priceUnit} (${formatDecimal(topTip.gainCents, 1, lang)} ${centsUnit} halvempi kuin ${winnerKey}).`
          : `With ${topTip.cardLabelEn}, ${topTip.chain} would drop to ${formatPriceNum(topTip.projectedPrice, lang)} ${priceUnit} (${formatDecimal(topTip.gainCents, 1, lang)} ${centsUnit} below ${winnerKey}).`;
      } else if (ranked.length >= 2) {
        const [runnerUpKey, runnerUp] = ranked[1];
        const marginCents = (runnerUp.effectivePrice - winner.effectivePrice) * 100;
        if (marginCents >= 0.1) {
          insight = fi
            ? `${winnerKey} on nyt ${formatDecimal(marginCents, 1, lang)} ${centsUnit} halvempi kuin ${runnerUpKey} lähelläsi.`
            : `${winnerKey} is currently ${formatDecimal(marginCents, 1, lang)} ${centsUnit} cheaper than ${runnerUpKey} nearby.`;
        }
      }
    }

    return { bestByGroup, lowestPrice, insight };
  }, [nearbyEvaluated, wallet.abcMobileEnabled, wallet.st1WayEnabled, wallet.nesteAppEnabled, includeCashback, isEv, priceUnit, centsUnit, fi, lang]);

  const applyPreset = (preset: PresetId) => {
    if (preset === 's_group') {
      onChangeWallet({
        ...wallet,
        includeCashbackAndPoints: true,
        abcMobileEnabled: true,
        sBonusPercent: 4,
        sMaksutapaetu: true,
        st1WayEnabled: false,
        nesteAppEnabled: false,
        kPlussaEnabled: false,
        seoCardEnabled: false,
      });
    } else if (preset === 'neste_plussa') {
      onChangeWallet({
        ...wallet,
        includeCashbackAndPoints: true,
        nesteAppEnabled: true,
        nesteCentsPerLiter: 2.5,
        kPlussaEnabled: true,
        kPlussaCentsPerLiter: 1.0,
        st1WayEnabled: false,
        abcMobileEnabled: false,
        seoCardEnabled: false,
      });
    } else if (preset === 'apps_only') {
      onChangeWallet({
        ...wallet,
        includeCashbackAndPoints: false,
        st1WayEnabled: true,
        st1WayCentsPerLiter: 2.0,
        nesteAppEnabled: true,
        nesteCentsPerLiter: 2.5,
        abcMobileEnabled: false,
        kPlussaEnabled: false,
        seoCardEnabled: false,
      });
    } else if (preset === 'autoliitto') {
      onChangeWallet({
        ...wallet,
        includeCashbackAndPoints: true,
        nesteAppEnabled: true,
        nesteCentsPerLiter: 2.1,
        st1WayEnabled: true,
        st1WayCentsPerLiter: 2.0,
        kPlussaEnabled: true,
        abcMobileEnabled: true,
      });
    }
  };

  const clearAllCards = () => {
    onChangeWallet({
      ...wallet,
      st1WayEnabled: false,
      nesteAppEnabled: false,
      kPlussaEnabled: false,
      abcMobileEnabled: false,
      seoCardEnabled: false,
      evPromoEnabled: false,
    });
  };

  const evOperatorRanking = useMemo(() => {
    if (!isEv) return [];
    const limitKm = nearbyLimitKm(nearbyEvaluated);
    const pool = nearbyEvaluated.filter(
      (e) => e.hasPrice && e.distanceKm <= limitKm && e.antiTroll.status !== 'suspected_troll'
    );
    const bestByOp = new Map<string, EvaluatedStation>();
    for (const item of pool) {
      const op = item.station.evOperator || (item.station.brand !== 'Other' ? item.station.brand : '');
      if (!op) continue;
      const cur = bestByOp.get(op);
      if (!cur || item.effectivePrice < cur.effectivePrice) {
        bestByOp.set(op, item);
      }
    }
    return Array.from(bestByOp.entries())
      .map(([op, best]) => ({ op, best }))
      .sort((a, b) => a.best.effectivePrice - b.best.effectivePrice)
      .slice(0, 4);
  }, [isEv, nearbyEvaluated]);

  const activeRowClass = 'bg-[var(--bg-elevated)]/40 border-l-2 border-l-[var(--signal-best)]';

  const evPromoCard = (
    <div className={`px-4 py-3.5 space-y-3 transition-colors ${wallet.evPromoEnabled ? activeRowClass : ''}`}>
      <label className="flex items-center justify-between gap-3 cursor-pointer">
        <div className="flex items-center gap-3 min-w-0">
          <ChainBadge
            brand={evPromoOperator === 'ABC-lataus' ? 'ABC' : evPromoOperator === 'Neste Lataus' ? 'Neste' : evPromoOperator === 'St1 Lataus' ? 'St1' : 'Other'}
            stationName={evPromoOperator === 'ALL' ? 'EV' : evPromoOperator}
            size="md"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold">
                {fi ? 'Kampanja-alennus / etukoodi' : 'EV promo / campaign code'}
              </span>
              {wallet.evPromoEnabled && (
                <span className="font-telemetry text-[12px] font-bold text-[var(--signal-best)]">
                  -{evPromoPct}
                  {fi ? ' %' : '%'}
                </span>
              )}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {fi
                ? 'Sähköauton latauskampanjat ja sovelluskupongit (esim. Lidl Plus)'
                : 'Temporary EV charging campaigns & app coupons (e.g. Lidl Plus)'}
            </div>
          </div>
        </div>
        <ToggleSwitch
          name="evPromoEnabled"
          checked={Boolean(wallet.evPromoEnabled)}
          onChange={(checked) =>
            onChangeWallet({
              ...wallet,
              evPromoEnabled: checked,
              evPromoOperator: wallet.evPromoOperator || 'Lidl',
              evPromoDiscountPercent: wallet.evPromoDiscountPercent || 30,
              evPromoLabel: wallet.evPromoLabel ?? 'Lidl Plus',
            })
          }
        />
      </label>

      {/* Active verified Finnish EV campaign quick-apply pill */}
      <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3 py-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
            Lidl Plus {fi ? '-30 % latauskuponki' : '-30% charging coupon'}
          </div>
          <div className="text-[12px] text-[var(--text-muted)] leading-snug">
            {fi
              ? 'Voimassa 17.12.–3.1. (4 latauskertaa Lidl Plus -sovelluksessa)'
              : 'Valid Dec 17 – Jan 3 (4 charges in the Lidl Plus app)'}
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            onChangeWallet({
              ...wallet,
              evPromoEnabled: true,
              evPromoOperator: 'Lidl',
              evPromoDiscountPercent: 30,
              evPromoLabel: 'Lidl Plus',
            })
          }
          className={`shrink-0 px-2.5 h-8 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
            wallet.evPromoEnabled && evPromoOperator === 'Lidl' && evPromoPct === 30
              ? 'bg-[var(--signal-best-bg)] text-[var(--signal-best)] border-[var(--signal-best)]/50'
              : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border-[var(--border-strong)]'
          }`}
        >
          {wallet.evPromoEnabled && evPromoOperator === 'Lidl' && evPromoPct === 30
            ? fi
              ? 'Käytössä'
              : 'Active'
            : fi
            ? 'Aktivoi'
            : 'Apply'}
        </button>
      </div>

      {wallet.evPromoEnabled && (
        <div className="space-y-2.5 pt-0.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="block text-[12px] text-[var(--text-secondary)]">
                {fi ? 'Latausverkko' : 'Charging network'}
              </span>
              <select
                value={evPromoOperator}
                onChange={(e) => {
                  const nextOp = e.target.value;
                  onChangeWallet({
                    ...wallet,
                    evPromoOperator: nextOp,
                    evPromoLabel: nextOp === 'Lidl' ? 'Lidl Plus' : nextOp === 'ALL' ? '' : nextOp,
                  });
                }}
                className="w-full h-9 px-2.5 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)]"
              >
                {EV_PROMO_OPERATORS.map((op) => (
                  <option key={op} value={op}>
                    {op === 'ALL' ? (fi ? 'Kaikki laturit' : 'All chargers') : op}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[12px] text-[var(--text-secondary)]">
                {fi ? 'Etukoodi tai nimi' : 'Code or label'}
              </span>
              <input
                type="text"
                maxLength={28}
                value={wallet.evPromoLabel ?? ''}
                onChange={(e) =>
                  onChangeWallet({ ...wallet, evPromoLabel: e.target.value.slice(0, 28) })
                }
                placeholder={fi ? 'esim. Lidl Plus' : 'e.g. Lidl Plus'}
                className="w-full h-9 px-2.5 rounded-lg text-xs bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)]"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ev-promo-pct" className="text-xs text-[var(--text-secondary)]">
                {fi ? 'Alennus (%)' : 'Discount (%)'}
              </label>
              <div className="inline-flex gap-1">
                {[10, 20, 30, 40].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onChangeWallet({ ...wallet, evPromoDiscountPercent: val })}
                    className={`px-2 h-7 rounded-md font-telemetry text-[12px] font-bold border transition-colors cursor-pointer ${
                      evPromoPct === val
                        ? 'bg-[var(--bg-surface)] text-[var(--signal-best)] border-[var(--signal-best)]/50'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    -{val}
                    {fi ? ' %' : '%'}
                  </button>
                ))}
              </div>
            </div>
            <input
              id="ev-promo-pct"
              type="range"
              min={5}
              max={50}
              step={5}
              value={evPromoPct}
              onChange={(e) =>
                onChangeWallet({ ...wallet, evPromoDiscountPercent: Number(e.target.value) })
              }
              className="bt-slider"
            />
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* Header & Estimated Savings Metric + Annual Driving Selector */}
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold tracking-tight">
              {fi ? 'Kanta-asiakasedut' : 'Loyalty discounts'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {fi
                ? 'Vaikuttaa suoraan jokaiseen karttahintaan.'
                : 'Applied live to every map pin and ranking.'}
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="font-telemetry text-xl font-extrabold text-[var(--signal-best)] whitespace-nowrap leading-none">
              ~{fi ? `${annualSavingsEur.toFixed(0)} €/v` : `€${annualSavingsEur.toFixed(0)}/yr`}
            </div>
            <div className="font-telemetry text-[12px] text-[var(--text-secondary)] whitespace-nowrap mt-1">
              ~{formatEur(perFillSavingsEur, lang)} /{' '}
              {isEv ? (fi ? 'lataus' : 'charge') : fi ? 'tankkaus' : 'fill'}
            </div>
            {bestCardName && (
              <div className="font-telemetry text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                {bestCardName} · -{formatDecimal(bestActiveCents, 1, lang)} {centsUnit}
              </div>
            )}
          </div>
        </div>

        {/* Editable Annual km/yr selector */}
        <div className="flex items-center justify-between gap-2">
          <div className="text-[12px] text-[var(--text-muted)] font-telemetry truncate">
            {carTitle(car, lang)} · {fuelShortLabel(car.fuelType, lang)} · ~
            {annualLiters.toLocaleString(fi ? 'fi-FI' : 'en-US')} {unitShort}/{fi ? 'v' : 'yr'}
          </div>
          <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shrink-0">
            {ANNUAL_KM_OPTIONS.map((km) => (
              <button
                key={km}
                type="button"
                onClick={() => onChangeWallet({ ...wallet, annualKm: km })}
                aria-pressed={annualKm === km}
                className={`px-2 h-7 rounded-md text-[12px] font-bold font-telemetry cursor-pointer transition-colors ${
                  annualKm === km
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {km / 1000}k km
              </button>
            ))}
          </div>
        </div>

        {/* Clean 2x2 Finnish Driver Presets + Clear action */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-[var(--text-muted)]">
              {fi ? 'Pikavalinnat' : 'Quick presets'}
            </span>
            {anyCardEnabled && (
              <button
                type="button"
                onClick={clearAllCards}
                className="text-[12px] font-semibold text-[var(--text-muted)] hover:text-[var(--signal-danger)] transition-colors cursor-pointer"
              >
                {fi ? 'Tyhjennä kortit' : 'Clear all'}
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 's_group', label: 'S-ryhmä' },
                { id: 'neste_plussa', label: 'K-Plussa + Neste' },
                { id: 'apps_only', label: fi ? 'Vain sovellukset' : 'Apps only' },
                { id: 'autoliitto', label: 'Autoliitto' },
              ] as const
            ).map((preset) => {
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyPreset(preset.id)}
                  className={`px-2.5 h-8 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer truncate ${
                    active
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--accent-primary)]/70 shadow-[var(--shadow-sm)]'
                      : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Live "Cheapest Chain Near You Right Now" Comparison Strip */}
      <section className="px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-[var(--text-secondary)]">
            {fi ? 'Halvin ketju lähelläsi juuri nyt' : 'Best net price near you now'}
          </h3>
          <span className="text-[12px] text-[var(--text-muted)]">
            {fi ? 'Napauta asemaa' : 'Tap to inspect'}
          </span>
        </div>

        {isEv && evOperatorRanking.length > 0 ? (
          <div className="grid grid-cols-4 gap-1.5">
            {evOperatorRanking.map(({ op, best }, idx) => {
              const isWinner =
                idx === 0 || Math.abs(best.effectivePrice - evOperatorRanking[0].best.effectivePrice) < 0.0005;
              const discCents = best.loyalty.totalDiscountEurPerLiter * 100;
              return (
                <button
                  key={op}
                  type="button"
                  onClick={() => onSelectStation(best.station.id)}
                  className={`flex flex-col items-center gap-1 px-1.5 py-2 rounded-xl border text-center transition-colors cursor-pointer ${
                    isWinner
                      ? 'bg-[var(--signal-best-bg)] border-[var(--signal-best)]/50'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <ChainBadge brand={best.station.brand} stationName={best.station.name} size="sm" />
                  <div className="font-telemetry text-[13px] font-extrabold leading-none text-[var(--text-primary)] mt-0.5">
                    {formatPriceNum(best.effectivePrice, lang)}
                  </div>
                  <div
                    className={`text-[12px] font-semibold leading-none truncate max-w-full ${
                      isWinner ? 'text-[var(--signal-best)]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {isWinner ? (fi ? 'Halvin' : 'Lowest') : op.split(' ')[0]}
                  </div>
                  {discCents >= 0.1 && (
                    <div className="font-telemetry text-[12px] font-bold text-[var(--signal-best)] leading-none">
                      -{formatDecimal(discCents, 1, lang)}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
        <div className="grid grid-cols-4 gap-1.5">
          {CHAIN_GROUPS.map(({ key, badgeBrand, label }) => {
            const best = chainComparison.bestByGroup[key];
            const isWinner =
              best !== null && Math.abs(best.effectivePrice - chainComparison.lowestPrice) < 0.0005;
            const activeCents = chainActiveCents[key];
            return (
              <button
                key={key}
                type="button"
                disabled={!best}
                onClick={() => best && onSelectStation(best.station.id)}
                className={`flex flex-col items-center gap-1 px-1.5 py-2 rounded-xl border text-center transition-colors ${
                  isWinner
                    ? 'bg-[var(--signal-best-bg)] border-[var(--signal-best)]/50 cursor-pointer'
                    : best
                    ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer'
                    : 'bg-[var(--bg-elevated)]/40 border-[var(--border-subtle)]/50 opacity-50 cursor-not-allowed'
                }`}
              >
                <ChainBadge brand={badgeBrand} size="sm" />
                <div className="font-telemetry text-[13px] font-extrabold leading-none text-[var(--text-primary)] mt-0.5">
                  {best ? formatPriceNum(best.effectivePrice, lang) : '—'}
                </div>
                <div
                  className={`text-[12px] font-semibold leading-none ${
                    isWinner ? 'text-[var(--signal-best)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {isWinner ? (fi ? 'Halvin' : 'Lowest') : label}
                </div>
                {activeCents > 0 && best && (
                  <div className="font-telemetry text-[12px] font-bold text-[var(--signal-best)] leading-none">
                    -{formatDecimal(activeCents, 1, lang)}
                  </div>
                )}
              </button>
            );
          })}
        </div>
        )}

        {chainComparison.insight && (
          <p className="text-[12px] text-[var(--text-secondary)] leading-snug bg-[var(--bg-elevated)]/70 border border-[var(--border-subtle)] rounded-lg px-2.5 py-2">
            {chainComparison.insight}
          </p>
        )}
      </section>

      {/* Instant Pump Discount vs Monthly Cashback Toggle */}
      <section className="px-4 py-3 bg-[var(--bg-elevated)]/30">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              {fi ? 'Sisällytä kuukausibonukset ja pisteet' : 'Include monthly cashback & points'}
            </div>
            <div className="text-[12px] text-[var(--text-muted)]">
              {includeCashback
                ? fi
                  ? 'S-Bonus ja K-Plussa mukana hinnoissa'
                  : 'Includes S-Bonus cashback & K-Plussa points'
                : fi
                ? 'Vain välittömät tolppa-alennukset (St1 Way, Neste, SEO)'
                : 'Instant pump discounts only (St1 Way, Neste, SEO)'}
            </div>
          </div>
          <ToggleSwitch
            name="includeCashbackAndPoints"
            checked={includeCashback}
            onChange={(checked) =>
              onChangeWallet({ ...wallet, includeCashbackAndPoints: checked })
            }
          />
        </label>
      </section>

      <form onSubmit={(e) => e.preventDefault()} className="divide-y divide-[var(--border-subtle)]">
        {isEv && evPromoCard}

        {/* St1 Way */}
        <div className={`px-4 py-3.5 space-y-3 transition-colors ${wallet.st1WayEnabled ? activeRowClass : ''}`}>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="flex items-center gap-3 min-w-0">
              <ChainBadge brand="St1" size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">St1 Way</span>
                  {activeSt1Cents > 0 && (
                    <span className="font-telemetry text-[12px] font-bold text-[var(--signal-best)]">
                      -{formatDecimal(activeSt1Cents, 1, lang)} {centsUnit}
                    </span>
                  )}
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  {fi ? 'Suora alennus kaikilla St1-asemilla' : 'Instant discount at all St1 stations'}
                </div>
              </div>
            </div>
            <ToggleSwitch
              name="st1WayEnabled"
              checked={wallet.st1WayEnabled}
              onChange={(checked) => onChangeWallet({ ...wallet, st1WayEnabled: checked })}
            />
          </label>

          {wallet.st1WayEnabled && (
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="st1-cents" className="text-xs text-[var(--text-secondary)]">
                  {fi ? 'Sovellusalennus' : 'App / card discount'}
                </label>
                <div className="inline-flex gap-1">
                  {[1.0, 1.5, 2.0, 2.5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onChangeWallet({ ...wallet, st1WayCentsPerLiter: val })}
                      className={`px-2 h-7 rounded-md font-telemetry text-[12px] font-bold border transition-colors cursor-pointer ${
                        Math.abs(wallet.st1WayCentsPerLiter - val) < 0.05
                          ? 'bg-[var(--bg-surface)] text-[var(--signal-best)] border-[var(--signal-best)]/50'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      -{formatDecimal(val, 1, lang)}
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="st1-cents"
                type="range"
                min={0.5}
                max={4.0}
                step={0.5}
                value={wallet.st1WayCentsPerLiter}
                onChange={(e) =>
                  onChangeWallet({
                    ...wallet,
                    st1WayCentsPerLiter: Number(e.target.value),
                  })
                }
                className="bt-slider"
              />
            </div>
          )}
        </div>

        {/* Neste App / Card + Clean Nested Stackable K-Plussa */}
        <div
          className={`px-4 py-3.5 space-y-3 transition-colors ${
            wallet.nesteAppEnabled || (includeCashback && wallet.kPlussaEnabled) ? activeRowClass : ''
          }`}
        >
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="flex items-center gap-3 min-w-0">
              <ChainBadge brand="Neste" size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">
                    {fi ? 'Neste-sovellus / kortti' : 'Neste App / Card'}
                  </span>
                  {activeNesteCents > 0 && (
                    <span className="font-telemetry text-[12px] font-bold text-[var(--signal-best)]">
                      -{formatDecimal(activeNesteCents, 1, lang)} {centsUnit}
                    </span>
                  )}
                </div>
                <div className="text-xs text-[var(--text-muted)]">Neste &amp; Neste Express</div>
              </div>
            </div>
            <ToggleSwitch
              name="nesteAppEnabled"
              checked={wallet.nesteAppEnabled}
              onChange={(checked) => onChangeWallet({ ...wallet, nesteAppEnabled: checked })}
            />
          </label>

          {wallet.nesteAppEnabled && (
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="neste-cents" className="text-xs text-[var(--text-secondary)]">
                  {fi ? 'Jäsenalennus' : 'Member discount'}
                </label>
                <div className="inline-flex gap-1">
                  {[1.5, 2.1, 2.5, 3.0].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onChangeWallet({ ...wallet, nesteCentsPerLiter: val })}
                      className={`px-2 h-7 rounded-md font-telemetry text-[12px] font-bold border transition-colors cursor-pointer ${
                        Math.abs(wallet.nesteCentsPerLiter - val) < 0.05
                          ? 'bg-[var(--bg-surface)] text-[var(--signal-best)] border-[var(--signal-best)]/50'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      -{formatDecimal(val, 1, lang)}
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="neste-cents"
                type="range"
                min={0.5}
                max={5.0}
                step={0.1}
                value={wallet.nesteCentsPerLiter}
                onChange={(e) =>
                  onChangeWallet({
                    ...wallet,
                    nesteCentsPerLiter: Number(e.target.value),
                  })
                }
                className="bt-slider"
              />
            </div>
          )}

          {/* Clean Nested K-Plussa Sub-Card */}
          <div
            className={`rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3 py-2.5 ${
              !includeCashback ? 'opacity-50' : ''
            }`}
          >
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {fi ? 'K-Plussa Nesteellä' : 'K-Plussa at Neste'}
                  </span>
                  {includeCashback && wallet.kPlussaEnabled && (
                    <span className="font-telemetry text-[12px] font-bold text-[var(--signal-best)]">
                      +{formatDecimal(wallet.kPlussaCentsPerLiter, 1, lang)} {centsUnit}
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  {!includeCashback
                    ? fi
                      ? 'Ohitettu (vain suorat alennukset)'
                      : 'Paused (instant discounts only)'
                    : isEv
                    ? fi
                      ? 'Vain polttoaineostoihin (ei sähköauton lataukseen)'
                      : 'Fuel purchases only (does not apply to EV charging)'
                    : wallet.nesteAppEnabled && wallet.kPlussaEnabled
                    ? fi
                      ? `Yhdistyy Neste-sovellukseen = yhteensä -${formatDecimal(activeNesteCents, 1, lang)} snt/L`
                      : `Stacks with Neste App = -${formatDecimal(activeNesteCents, 1, lang)} c/L total`
                    : fi
                    ? `+${formatDecimal(wallet.kPlussaCentsPerLiter, 1, lang)} snt/L piste-etu (toimii myös yksin)`
                    : `+${formatDecimal(wallet.kPlussaCentsPerLiter, 1, lang)} c/L point value (stacks or standalone)`}
                </div>
              </div>
              <ToggleSwitch
                name="kPlussaEnabled"
                checked={wallet.kPlussaEnabled}
                onChange={(checked) => onChangeWallet({ ...wallet, kPlussaEnabled: checked })}
              />
            </label>
          </div>
        </div>

        {/* ABC-mobiili / S-Etukortti + Real Finnish Tankkausbonus */}
        <div
          className={`px-4 py-3.5 space-y-3 transition-colors ${
            !includeCashback ? 'opacity-55' : wallet.abcMobileEnabled ? activeRowClass : ''
          }`}
        >
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="flex items-center gap-3 min-w-0">
              <ChainBadge brand="ABC" size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">ABC-mobiili / S-Etukortti</span>
                  {activeAbcCents > 0 && (
                    <span className="font-telemetry text-[12px] font-bold text-[var(--signal-best)]">
                      ≈ -{formatDecimal(activeAbcCents, 1, lang)} {centsUnit}
                    </span>
                  )}
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  {!includeCashback
                    ? fi
                      ? 'Kuukausibonus ohitettu (vain suora alennus)'
                      : 'Monthly cashback paused (instant only)'
                    : isEv
                    ? fi
                      ? 'Vaatii S-Etukortin tai ABC-mobiilin ABC-latauksen S-Bonukseen'
                      : 'Requires S-Etukortti or ABC-mobiili for ABC charging S-Bonus'
                    : fi
                    ? 'Vaatii S-Etukortin tai ABC-mobiilin Tankkausbonukseen'
                    : 'Requires S-Etukortti or ABC-mobiili for refuel bonus'}
                </div>
              </div>
            </div>
            <ToggleSwitch
              name="abcMobileEnabled"
              checked={wallet.abcMobileEnabled}
              onChange={(checked) => onChangeWallet({ ...wallet, abcMobileEnabled: checked })}
            />
          </label>

          {wallet.abcMobileEnabled && (
            <div className="space-y-3 pt-0.5">
              <fieldset className="border-0 p-0">
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <legend className="text-xs text-[var(--text-secondary)]">
                    {isEv
                      ? fi
                        ? 'Bonustaso (%)'
                        : 'Bonus tier (%)'
                      : fi
                      ? 'Bonustaso (snt/L)'
                      : 'Bonus tier (c/L)'}
                  </legend>
                  <span className="font-telemetry text-[12px] font-bold text-[var(--signal-best)] whitespace-nowrap">
                    {formatDecimal(abcBreakdown.tankkausCents, 1, lang)}
                    {wallet.sMaksutapaetu
                      ? ` + ${formatDecimal(abcBreakdown.maksutapaCents, 1, lang)}`
                      : ''}{' '}
                    = -{formatDecimal(abcBreakdown.totalCents, 1, lang)} {centsUnit}
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label={
                    isEv
                      ? fi
                        ? 'Bonustaso (%)'
                        : 'Bonus tier (%)'
                      : fi
                      ? 'Bonustaso (snt/L)'
                      : 'Bonus tier (c/L)'
                  }
                  className="grid grid-cols-5 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
                >
                  {[1, 2, 3, 4, 5].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      role="radio"
                      aria-checked={wallet.sBonusPercent === pct}
                      onClick={() => onChangeWallet({ ...wallet, sBonusPercent: pct })}
                      className={`flex flex-col items-center justify-center min-h-[44px] rounded-md cursor-pointer transition-colors ${
                        wallet.sBonusPercent === pct
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]'
                          : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="text-xs font-bold font-telemetry leading-none">
                        {pct}
                        {fi ? ' %' : '%'}
                      </span>
                      {!isEv && (
                        <span className="text-[12px] text-[var(--text-muted)] font-telemetry mt-0.5 leading-none">
                          {pct} {fi ? 'snt' : 'c'}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </fieldset>

              {/* Single clean payment-method selector */}
              <div className="space-y-1.5">
                <div className="text-[12px] text-[var(--text-secondary)]">
                  {fi ? 'Maksutapa ABC:llä' : 'How you pay at ABC'}
                </div>
                <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                  <button
                    type="button"
                    aria-pressed={!wallet.sMaksutapaetu}
                    onClick={() => onChangeWallet({ ...wallet, sMaksutapaetu: false })}
                    className={`flex flex-col items-center justify-center py-1.5 px-2 rounded-md text-center transition-colors cursor-pointer ${
                      !wallet.sMaksutapaetu
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]'
                        : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="text-[12px] font-semibold leading-tight">
                      {fi ? 'Muu kortti + S-Etu' : 'Other card + S-Card'}
                    </span>
                    <span className="text-[12px] text-[var(--text-muted)] leading-tight mt-0.5">
                      {isEv
                        ? fi
                          ? 'Vain S-Bonus'
                          : 'S-Bonus only'
                        : fi
                        ? 'Vain Tankkausbonus'
                        : 'Refuel bonus only'}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={wallet.sMaksutapaetu}
                    onClick={() => onChangeWallet({ ...wallet, sMaksutapaetu: true })}
                    className={`flex flex-col items-center justify-center py-1.5 px-2 rounded-md text-center transition-colors cursor-pointer ${
                      wallet.sMaksutapaetu
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]'
                        : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="text-[12px] font-semibold leading-tight">
                      S-Etukortti Visa
                    </span>
                    <span className="text-[12px] text-[var(--signal-best)] font-semibold leading-tight mt-0.5">
                      {fi ? '+0,5 % Maksutapaetu' : '+0.5% payment bonus'}
                    </span>
                  </button>
                </div>

                <p className="text-[12px] text-[var(--text-muted)] leading-snug">
                  {isEv
                    ? fi
                      ? 'Maksa ABC-mobiililla tai näytä S-Etukortti, jotta S-Bonus kertyy latauksesta.'
                      : 'Pay in ABC-mobiili or scan S-Etukortti to earn 1–5% S-Bonus on ABC charging.'
                    : fi
                    ? 'Näytä S-Etukortti tai maksa ABC-mobiililla. Muulla kortilla yksinään bonusta ei kerry (0 snt/L).'
                    : 'Scan S-Etukortti or pay in ABC-mobiili at the pump — without it, 1–5% refuel bonus is not counted.'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* SEO Club Card + Quick Ticks & Slider */}
        <div className={`px-4 py-3.5 space-y-3 transition-colors ${wallet.seoCardEnabled ? activeRowClass : ''}`}>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="flex items-center gap-3 min-w-0">
              <ChainBadge brand="SEO" size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">
                    {fi ? 'SEO-etukortti' : 'SEO Club Card'}
                  </span>
                  {activeSeoCents > 0 && (
                    <span className="font-telemetry text-[12px] font-bold text-[var(--signal-best)]">
                      -{formatDecimal(activeSeoCents, 1, lang)} {centsUnit}
                    </span>
                  )}
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  {fi ? 'Paikallinen SEO-jäsenkortti' : 'Local SEO co-op card'}
                </div>
              </div>
            </div>
            <ToggleSwitch
              name="seoCardEnabled"
              checked={wallet.seoCardEnabled}
              onChange={(checked) => onChangeWallet({ ...wallet, seoCardEnabled: checked })}
            />
          </label>

          {wallet.seoCardEnabled && (
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="seo-cents" className="text-xs text-[var(--text-secondary)]">
                  {fi ? 'Korttialennus' : 'Card discount'}
                </label>
                <div className="inline-flex gap-1">
                  {[1.0, 1.5, 2.0, 2.5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onChangeWallet({ ...wallet, seoCentsPerLiter: val })}
                      className={`px-2 h-7 rounded-md font-telemetry text-[12px] font-bold border transition-colors cursor-pointer ${
                        Math.abs(wallet.seoCentsPerLiter - val) < 0.05
                          ? 'bg-[var(--bg-surface)] text-[var(--signal-best)] border-[var(--signal-best)]/50'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      -{formatDecimal(val, 1, lang)}
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="seo-cents"
                type="range"
                min={0.5}
                max={3.5}
                step={0.5}
                value={wallet.seoCentsPerLiter}
                onChange={(e) =>
                  onChangeWallet({
                    ...wallet,
                    seoCentsPerLiter: Number(e.target.value),
                  })
                }
                className="bt-slider"
              />
            </div>
          )}
        </div>

        {!isEv && evPromoCard}
      </form>

      <div className="px-4 py-3 text-[12px] text-[var(--text-muted)]">
        {fi
          ? 'Teboil-asemat on piilotettu toiminnan ollessa keskeytettynä Suomessa.'
          : 'Teboil stations are hidden while operations in Finland remain suspended.'}
      </div>
    </div>
  );
};
