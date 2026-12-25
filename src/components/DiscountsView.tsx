import React, { useMemo } from 'react';
import type { CarProfile, EvaluatedStation, LoyaltyWallet, StationBrand } from '../types/fuel';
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

type ChainGroupKey = 'Neste' | 'St1' | 'ABC' | 'SEO';
const CHAIN_GROUPS: Array<{ key: ChainGroupKey; badgeBrand: StationBrand; label: string }> = [
  { key: 'Neste', badgeBrand: 'Neste', label: 'Neste' },
  { key: 'St1', badgeBrand: 'St1', label: 'St1' },
  { key: 'ABC', badgeBrand: 'ABC', label: 'ABC' },
  { key: 'SEO', badgeBrand: 'SEO', label: 'SEO' },
];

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
  const centsUnit = fi ? 'snt/L' : 'c/L';
  const includeCashback = wallet.includeCashbackAndPoints !== false;
  const annualKm = wallet.annualKm || 18_000;
  const annualLiters = Math.round((annualKm / 100) * getEffectiveConsumption(car));

  const abcBreakdown = calculateAbcBonusCents(
    usualPrice > 0 ? usualPrice : 1.8,
    wallet.sBonusPercent,
    wallet.sMaksutapaetu
  );

  const activeNesteCents =
    (wallet.nesteAppEnabled ? wallet.nesteCentsPerLiter : 0) +
    (includeCashback && wallet.kPlussaEnabled ? wallet.kPlussaCentsPerLiter : 0);
  const activeAbcCents =
    includeCashback && wallet.abcMobileEnabled ? abcBreakdown.totalCents : 0;
  const activeSt1Cents = wallet.st1WayEnabled ? wallet.st1WayCentsPerLiter : 0;
  const activeSeoCents = wallet.seoCardEnabled ? wallet.seoCentsPerLiter : 0;

  const bestActiveCents = Math.max(activeSt1Cents, activeNesteCents, activeAbcCents, activeSeoCents);
  const annualSavingsEur = (annualLiters * bestActiveCents) / 100;
  const perFillSavingsEur = (car.typicalFillLiters * bestActiveCents) / 100;

  // Live "cheapest verified station near you per chain" scoreboard
  const chainBestNearby = useMemo(() => {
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
      const key: ChainGroupKey =
        item.station.brand === 'Neste Express' ? 'Neste' : item.station.brand;
      const cur = bestByGroup[key];
      if (!cur || item.effectivePrice < cur.effectivePrice) {
        bestByGroup[key] = item;
      }
    }

    const foundPrices = Object.values(bestByGroup)
      .filter((x): x is EvaluatedStation => Boolean(x))
      .map((x) => x.effectivePrice);
    const lowestPrice = foundPrices.length > 0 ? Math.min(...foundPrices) : Number.POSITIVE_INFINITY;

    return { bestByGroup, lowestPrice };
  }, [nearbyEvaluated]);

  const applyPreset = (preset: 's_group' | 'neste_plussa' | 'apps_only' | 'autoliitto') => {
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

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* Header & Estimated Savings Metric + Annual Driving Selector */}
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold tracking-tight">
              {fi ? 'Kanta-asiakasedut' : 'Loyalty Discounts'}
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
            <div className="font-telemetry text-[11px] text-[var(--text-secondary)] whitespace-nowrap mt-1">
              ~{formatEur(perFillSavingsEur, lang)} / {fi ? 'tankkaus' : 'fill'}
            </div>
            {bestActiveCents > 0 && (
              <div className="font-telemetry text-[10.5px] text-[var(--text-muted)] whitespace-nowrap">
                {fi ? 'jopa' : 'up to'} -{formatDecimal(bestActiveCents, 1, lang)} {centsUnit}
              </div>
            )}
          </div>
        </div>

        {/* Editable Annual km/yr selector */}
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] text-[var(--text-muted)] font-telemetry truncate">
            {carTitle(car, lang)} · ~{annualLiters.toLocaleString(fi ? 'fi-FI' : 'en-US')} L/
            {fi ? 'v' : 'yr'}
          </div>
          <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shrink-0">
            {ANNUAL_KM_OPTIONS.map((km) => (
              <button
                key={km}
                type="button"
                onClick={() => onChangeWallet({ ...wallet, annualKm: km })}
                aria-pressed={annualKm === km}
                className={`px-2 h-6 rounded-md text-[10.5px] font-bold font-telemetry cursor-pointer transition-colors ${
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

        {/* 1-Tap Finnish Driver Presets */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 's_group', label: 'S-Ryhmä' },
              { id: 'neste_plussa', label: 'K-Plussa + Neste' },
              { id: 'apps_only', label: fi ? 'Vain sovellukset' : 'Apps only' },
              { id: 'autoliitto', label: 'Autoliitto' },
            ] as const
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              className="px-2.5 h-7 rounded-lg text-[11px] font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </section>

      {/* Live "Cheapest Chain Near You Right Now" Comparison Strip */}
      <section className="px-4 py-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-[var(--text-secondary)]">
            {fi ? 'Halvin ketju lähelläsi juuri nyt' : 'Best net price near you now'}
          </h3>
          <span className="text-[10.5px] text-[var(--text-muted)]">
            {fi ? 'Napauta asemaa' : 'Tap to inspect'}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {CHAIN_GROUPS.map(({ key, badgeBrand, label }) => {
            const best = chainBestNearby.bestByGroup[key];
            const isWinner =
              best !== null && Math.abs(best.effectivePrice - chainBestNearby.lowestPrice) < 0.0005;
            return (
              <button
                key={key}
                type="button"
                disabled={!best}
                onClick={() => best && onSelectStation(best.station.id)}
                className={`flex flex-col items-center gap-1.5 px-1.5 py-2 rounded-xl border text-center transition-colors ${
                  isWinner
                    ? 'bg-[var(--signal-best-bg)] border-[var(--signal-best)]/50 cursor-pointer'
                    : best
                    ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer'
                    : 'bg-[var(--bg-elevated)]/40 border-[var(--border-subtle)]/50 opacity-50 cursor-not-allowed'
                }`}
              >
                <ChainBadge brand={badgeBrand} size="sm" />
                <div className="font-telemetry text-[13px] font-extrabold leading-none text-[var(--text-primary)]">
                  {best ? formatPriceNum(best.effectivePrice, lang) : '—'}
                </div>
                <div
                  className={`text-[10px] font-semibold leading-none ${
                    isWinner ? 'text-[var(--signal-best)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {isWinner ? (fi ? 'Halvin' : 'Lowest') : label}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Instant Pump Discount vs Monthly Cashback Toggle */}
      <section className="px-4 py-3 bg-[var(--bg-elevated)]/40">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              {fi ? 'Sisällytä kuukausibonukset ja pisteet' : 'Include monthly cashback & points'}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {includeCashback
                ? fi
                  ? 'S-Bonus ja K-Plussa mukana hinnoissa'
                  : 'Includes S-Bonus cashback & K-Plussa points'
                : fi
                ? 'Vain välittömät tolppaalennukset (St1 Way, Neste, SEO)'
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
        {/* St1 Way */}
        <div className="px-4 py-3.5 space-y-3">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="flex items-center gap-3 min-w-0">
              <ChainBadge brand="St1" size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">St1 Way</span>
                  {activeSt1Cents > 0 && (
                    <span className="font-telemetry text-[11px] font-bold text-[var(--signal-best)]">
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
            <div className="pl-[60px]">
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="st1-cents" className="text-[var(--text-secondary)]">
                  {fi ? 'Sovellusalennus' : 'App / card discount'}
                </label>
                <span className="font-telemetry font-bold text-[var(--signal-best)]">
                  -{formatDecimal(wallet.st1WayCentsPerLiter, 1, lang)} {centsUnit}
                </span>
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

        {/* Neste App / Card + Independent Stackable K-Plussa */}
        <div className="px-4 py-3.5 space-y-3">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="flex items-center gap-3 min-w-0">
              <ChainBadge brand="Neste" size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">
                    {fi ? 'Neste-appi / kortti' : 'Neste App / Card'}
                  </span>
                  {activeNesteCents > 0 && (
                    <span className="font-telemetry text-[11px] font-bold text-[var(--signal-best)]">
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
            <div className="pl-[60px]">
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="neste-cents" className="text-[var(--text-secondary)]">
                  {fi ? 'Jäsenalennus' : 'Member discount'}
                </label>
                <span className="font-telemetry font-bold text-[var(--signal-best)]">
                  -{formatDecimal(wallet.nesteCentsPerLiter, 1, lang)} {centsUnit}
                </span>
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

          <div
            className={`pl-[60px] pt-1.5 border-t border-[var(--border-subtle)]/60 ${
              !includeCashback ? 'opacity-50' : ''
            }`}
          >
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {fi ? 'K-Plussa Nesteellä' : 'K-Plussa at Neste'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {!includeCashback
                    ? fi
                      ? 'Ohitettu (vain suorat alennukset)'
                      : 'Paused (instant discounts only)'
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

        {/* ABC-mobiili / S-Etukortti + Real Finnish Tankkausbonus (1–5 c/L + optional +0.5% Visa Maksutapaetu) */}
        <div className={`px-4 py-3.5 space-y-3 ${!includeCashback ? 'opacity-55' : ''}`}>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="flex items-center gap-3 min-w-0">
              <ChainBadge brand="ABC" size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">
                    {fi ? 'ABC-mobiili / S-Etukortti' : 'ABC-mobiili / S-Etukortti'}
                  </span>
                  {activeAbcCents > 0 && (
                    <span className="font-telemetry text-[11px] font-bold text-[var(--signal-best)]">
                      ≈ -{formatDecimal(activeAbcCents, 1, lang)} {centsUnit}
                    </span>
                  )}
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  {!includeCashback
                    ? fi
                      ? 'Kuukausibonus ohitettu (vain suora alennus)'
                      : 'Monthly cashback paused (instant only)'
                    : fi
                    ? 'Vaatii S-Etukortin tai ABC-mobiilin Tankkausbonukseen'
                    : 'Requires S-Etukortti or ABC-mobiili for Tankkausbonus'}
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
            <div className="pl-[60px] space-y-3">
              <fieldset className="border-0 p-0">
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <legend className="text-xs text-[var(--text-secondary)]">
                    {fi ? 'Bonustaso (snt/L)' : 'Bonus tier (c/L)'}
                  </legend>
                  <span className="font-telemetry text-[11.5px] font-bold text-[var(--signal-best)] whitespace-nowrap">
                    {formatDecimal(abcBreakdown.tankkausCents, 1, lang)}
                    {wallet.sMaksutapaetu
                      ? ` + ${formatDecimal(abcBreakdown.maksutapaCents, 1, lang)}`
                      : ''}{' '}
                    = -{formatDecimal(abcBreakdown.totalCents, 1, lang)} {centsUnit}
                  </span>
                </div>
                <div className="grid grid-cols-5 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                  {[1, 2, 3, 4, 5].map((pct) => (
                    <label
                      key={pct}
                      className={`flex flex-col items-center justify-center h-10 rounded-md cursor-pointer transition-colors ${
                        wallet.sBonusPercent === pct
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]'
                          : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="sBonusPercent"
                        value={pct}
                        checked={wallet.sBonusPercent === pct}
                        onChange={() => onChangeWallet({ ...wallet, sBonusPercent: pct })}
                        className="visually-hidden"
                      />
                      <span className="text-xs font-bold font-telemetry leading-none">{pct}%</span>
                      <span className="text-[9.5px] text-[var(--text-muted)] font-telemetry mt-0.5 leading-none">
                        {pct} {fi ? 'snt' : 'c'}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {/* Single clean payment-method selector (no duplicate S-Bonus toggle!) */}
              <div className="space-y-1.5">
                <div className="text-[11px] text-[var(--text-secondary)]">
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
                    <span className="text-[11px] font-semibold leading-tight">
                      {fi ? 'Muu kortti + S-Etu' : 'Other card + S-Card'}
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)] leading-tight mt-0.5">
                      {fi ? 'Vain Tankkausbonus' : 'Tankkausbonus only'}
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
                    <span className="text-[11px] font-semibold leading-tight">
                      S-Etukortti Visa
                    </span>
                    <span className="text-[10px] text-[var(--signal-best)] font-semibold leading-tight mt-0.5">
                      {fi ? '+0,5 % Maksutapaetu' : '+0.5% Maksutapaetu'}
                    </span>
                  </button>
                </div>

                <p className="text-[10.5px] text-[var(--text-muted)] leading-snug">
                  {fi
                    ? 'Näytä S-Etukortti tai maksa ABC-mobiililla — muulla kortilla yksinään bonusta ei kerry (0 snt/L).'
                    : 'Swipe S-Etukortti or pay in ABC-mobiili at the pump — without it, 1–5% Tankkausbonus is not counted.'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* SEO Club Card + Slider */}
        <div className="px-4 py-3.5 space-y-3">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="flex items-center gap-3 min-w-0">
              <ChainBadge brand="SEO" size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">
                    {fi ? 'SEO-etukortti' : 'SEO Club Card'}
                  </span>
                  {activeSeoCents > 0 && (
                    <span className="font-telemetry text-[11px] font-bold text-[var(--signal-best)]">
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
            <div className="pl-[60px]">
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="seo-cents" className="text-[var(--text-secondary)]">
                  {fi ? 'Korttialennus' : 'Card discount'}
                </label>
                <span className="font-telemetry font-bold text-[var(--signal-best)]">
                  -{formatDecimal(wallet.seoCentsPerLiter, 1, lang)} {centsUnit}
                </span>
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
      </form>

      <div className="px-4 py-3 text-[11px] text-[var(--text-muted)]">
        {fi
          ? 'Teboil-asemat on piilotettu toiminnan ollessa keskeytettynä Suomessa.'
          : 'Teboil stations are hidden while operations in Finland remain suspended.'}
      </div>
    </div>
  );
};
