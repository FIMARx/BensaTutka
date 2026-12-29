import React, { useMemo } from 'react';
import { ArrowLeft, ShareNetwork } from '@phosphor-icons/react';
import { FUEL_LABELS, fuelShortLabel, type EvaluatedStation, type EvChargeType, type FuelType } from '../types/fuel';
import { computeTownFreshness, slugifyTown } from '../engine/townFreshness';
import { getCleanStationTitle } from '../engine/stationDisplay';
import { formatPriceNum, getPriceFreshness, type Language } from '../i18n/translations';
import { ChainBadge } from './BrandIcons';
import { EvChargeModeBar } from './PhoneTopBar';

interface TownPricesViewProps {
  townSlug: string;
  fuelType: FuelType;
  evChargeMode?: EvChargeType;
  onChangeEvChargeMode?: (mode: EvChargeType) => void;
  allEvaluated: EvaluatedStation[];
  lang: Language;
  onChangeFuelType: (fuel: FuelType) => void;
  onSelectStation: (stationId: string) => void;
  onOpenReport: (stationId: string) => void;
  onBack: () => void;
  onNotify: (fi: string, en: string) => void;
}

export const TownPricesView: React.FC<TownPricesViewProps> = ({
  townSlug,
  fuelType,
  evChargeMode = 'DC',
  onChangeEvChargeMode,
  allEvaluated,
  lang,
  onChangeFuelType,
  onSelectStation,
  onOpenReport,
  onBack,
  onNotify,
}) => {
  const fi = lang === 'fi';
  const isEv = fuelType === 'EV';
  const unit = isEv ? '€/kWh' : '€';
  const freshness = useMemo(
    () => computeTownFreshness(allEvaluated, townSlug),
    [allEvaluated, townSlug]
  );

  const isTrustworthy = (e: EvaluatedStation) =>
    e.hasPrice && e.priceEntry?.status !== 'disputed' && e.antiTroll.status !== 'suspected_troll';

  const townStations = useMemo(() => {
    const slug = slugifyTown(townSlug);
    return allEvaluated
      .filter((e) => slugifyTown(e.station.city) === slug)
      .sort((a, b) => {
        const aOk = isTrustworthy(a);
        const bOk = isTrustworthy(b);
        if (aOk !== bOk) return aOk ? -1 : 1;
        if (a.hasPrice !== b.hasPrice) return a.hasPrice ? -1 : 1;
        if (a.hasPrice && b.hasPrice) return a.effectivePrice - b.effectivePrice;
        return a.station.name.localeCompare(b.station.name, 'fi');
      });
  }, [allEvaluated, townSlug]);

  const cheapest = townStations.find(isTrustworthy) ?? null;

  const handleShare = async () => {
    const url = `${window.location.origin}/hinnat/${encodeURIComponent(freshness.slug)}`;
    const title = isEv
      ? fi
        ? `Halvin lataus: ${freshness.town} · BensaTutka`
        : `Cheapest EV charging in ${freshness.town} · BensaTutka`
      : fi
      ? `Halvin bensa: ${freshness.town} · BensaTutka`
      : `Cheapest fuel in ${freshness.town} · BensaTutka`;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      onNotify('Paikkakunnan linkki kopioitu', 'Town link copied');
    } catch {
      // Ignore cancel
    }
  };

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      <section className="px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label={fi ? 'Takaisin' : 'Back'}
            className="w-11 h-11 -ml-2 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
          >
            <ArrowLeft size={20} weight="bold" />
          </button>
          <div className="min-w-0">
            <h1 className="text-[16px] font-bold tracking-tight truncate">
              {isEv
                ? fi
                  ? `Lataushinnat: ${freshness.town}`
                  : `EV charging prices: ${freshness.town}`
                : fi
                ? `Polttoainehinnat: ${freshness.town}`
                : `Fuel prices: ${freshness.town}`}
            </h1>
            <p className="text-[12px] text-[var(--text-muted)]">
              {freshness.totalStations}{' '}
              {fi
                ? freshness.totalStations === 1
                  ? 'asema'
                  : 'asemaa'
                : freshness.totalStations === 1
                ? 'station'
                : 'stations'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleShare()}
          aria-label={fi ? 'Jaa sivu' : 'Share page'}
          className="w-11 h-11 -mr-2 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
        >
          <ShareNetwork size={19} />
        </button>
      </section>

      {/* Town freshness bar (Phase 7) */}
      <section className="px-4 py-4 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              {fi
                ? `${freshness.checkedWithin24h} / ${freshness.totalStations} asemaa tarkistettu 24 t sisällä`
                : `${freshness.checkedWithin24h} of ${freshness.totalStations} stations checked in 24h`}
            </span>
            <span className="font-telemetry font-bold text-[var(--accent-text)]">
              {freshness.percent} %
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden border border-[var(--border-subtle)]">
            <div
              className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-300"
              style={{ width: `${Math.max(freshness.checkedWithin24h > 0 ? 4 : 0, freshness.percent)}%` }}
            />
          </div>
          <p className="text-[12px] text-[var(--text-muted)]">
            {freshness.percent >= 80
              ? fi
                ? 'Hienoa! Paikkakunnan hintatilanne on erittäin tuore.'
                : 'Great! This town’s prices are up to date.'
              : fi
              ? 'Tavoite: 80 % asemista tuoreena. Puuttuvien asemien tarkistus tuo eniten pisteitä.'
              : 'Goal: 80% fresh. Checking missing stations earns the highest points.'}
          </p>
        </div>

        <div className="grid grid-cols-4 gap-1 p-0.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
          {(Object.keys(FUEL_LABELS) as FuelType[]).map((ft) => (
            <button
              key={ft}
              type="button"
              onClick={() => onChangeFuelType(ft)}
              className={`min-h-[44px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                fuelType === ft
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {fuelShortLabel(ft, lang)}
            </button>
          ))}
        </div>

        {isEv && onChangeEvChargeMode && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              {fi ? 'Lataustapa' : 'Charging'}
            </span>
            <EvChargeModeBar
              mode={evChargeMode}
              lang={lang}
              onChange={onChangeEvChargeMode}
              compact
            />
          </div>
        )}

        {cheapest && (
          <button
            type="button"
            onClick={() => onSelectStation(cheapest.station.id)}
            className="w-full p-3 rounded-xl bg-[var(--signal-best-faint)] border border-[var(--signal-best)]/30 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-[12px] font-bold text-[var(--signal-best)]">
                {fi
                  ? `Halvin ${fuelShortLabel(fuelType, lang)} juuri nyt`
                  : `Cheapest ${fuelShortLabel(fuelType, lang)} now`}
              </div>
              <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                {getCleanStationTitle(cheapest.station)}
              </div>
            </div>
            <span className="font-telemetry text-lg font-extrabold text-[var(--signal-best)] shrink-0">
              {formatPriceNum(cheapest.effectivePrice, lang)} {unit}
            </span>
          </button>
        )}
      </section>

      <section className="divide-y divide-[var(--border-subtle)]">
        {townStations.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
            {fi ? 'Tältä paikkakunnalta ei löytynyt asemia.' : 'No stations found for this town.'}
          </div>
        ) : (
          townStations.map((item) => {
            const fresh =
              item.hasPrice && item.priceEntry
                ? getPriceFreshness(item.priceEntry.checkedAt ?? item.priceEntry.updatedAt, lang)
                : null;
            return (
              <div
                key={item.station.id}
                className="px-4 py-3 flex items-center justify-between gap-2.5"
              >
                <button
                  type="button"
                  onClick={() => onSelectStation(item.station.id)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <ChainBadge brand={item.station.brand} stationName={item.station.name} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {getCleanStationTitle(item.station)}
                    </div>
                    <div className="text-[12px] text-[var(--text-muted)] truncate">
                      {fresh ? fresh.relative : fi ? 'Ei hintaa' : 'No price yet'}
                    </div>
                  </div>
                </button>
                {item.hasPrice ? (
                  <button
                    type="button"
                    onClick={() => onSelectStation(item.station.id)}
                    className="font-telemetry text-sm font-extrabold text-[var(--text-primary)] min-h-[44px] px-2 cursor-pointer shrink-0"
                  >
                    {formatPriceNum(item.effectivePrice, lang)} {unit}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenReport(item.station.id)}
                    className="px-3 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--accent-primary-soft)] text-[var(--accent-text)] border border-[var(--accent-primary)]/30 cursor-pointer shrink-0"
                  >
                    {fi ? 'Ilmoita' : 'Report'}
                  </button>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
};
