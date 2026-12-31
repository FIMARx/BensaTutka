import React from 'react';
import { CheckCircle, Clock, ShareNetwork, Star } from '@phosphor-icons/react';
import type { CarProfile, EvaluatedStation, EvChargeType, HikeRadarAnalysis } from '../types/fuel';
import type { BeatenCheaperStation } from '../engine/fuelMath';
import {
  formatEur,
  formatKm,
  formatPriceNum,
  getPriceFreshness,
  type Language,
  type Translations,
} from '../i18n/translations';
import {
  estimateOneWayMinutes,
  formatEvFeeSummary,
  getCleanStationTitle,
  getPlainLoyaltyName,
  getReadableStationLocation,
} from '../engine/stationDisplay';
import {
  getNativeMapsNavigationUrl,
  getNavLinkProps,
  getWazeNavigationUrl,
  isAppleDevice,
} from '../services/externalGeo';
import { AppleMapsIcon, ChainBadge, GoogleMapsIcon, WazeIcon } from './BrandIcons';

interface TopPickHeroProps {
  item: EvaluatedStation;
  car: CarProfile;
  radar: HikeRadarAnalysis;
  beatenCheaper: BeatenCheaperStation | null;
  mode: 'simple' | 'pro';
  evChargeMode?: EvChargeType;
  navApp: 'waze' | 'google';
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onShareDeal: () => void;
  onOpenDetails: () => void;
  lang: Language;
  t: Translations;
}

export const TopPickHero: React.FC<TopPickHeroProps> = ({
  item,
  car,
  radar,
  beatenCheaper,
  mode,
  evChargeMode = 'DC',
  navApp,
  isFavorite,
  onToggleFavorite,
  onShareDeal,
  onOpenDetails,
  lang,
  t,
}) => {
  const { station, loyalty } = item;
  const isFi = lang === 'fi';
  const isSimple = mode === 'simple';
  const mins = estimateOneWayMinutes(item.distanceKm);
  const displayTitle = getCleanStationTitle(station);
  const locationText = getReadableStationLocation(station);
  const plainLoyalty = getPlainLoyaltyName(loyalty.labels);
  const discountCents = Math.round(loyalty.totalDiscountEurPerLiter * 100);
  const freshness =
    item.priceEntry &&
    getPriceFreshness(item.priceEntry.checkedAt ?? item.priceEntry.updatedAt, lang);
  const apple = isAppleDevice();
  const navLinkProps = getNavLinkProps();
  const navUrl =
    navApp === 'waze'
      ? getWazeNavigationUrl(station.lat, station.lng)
      : getNativeMapsNavigationUrl(station.lat, station.lng, station.name);

  const radarDotClass =
    radar.verdict === 'fill_now'
      ? 'bg-[var(--signal-danger)]'
      : radar.verdict === 'watch'
      ? 'bg-[var(--signal-warn)]'
      : 'bg-[var(--signal-best)]';

  const radarHint =
    radar.verdict === 'fill_now'
      ? radar.spikingStations.length >= 2
        ? t.radarHintFillNow
        : t.radarHintFillSoon
      : radar.verdict === 'watch'
      ? t.radarHintWatch
      : t.radarHintWait;

  // Plain-language proof of why #1 beat cheaper prices further away
  const isEv = item.fuelType === 'EV';
  const evFeeSummary = isEv ? formatEvFeeSummary(item, lang) : '';
  const unitPriceLbl = isEv ? '€/kWh' : '€/L';
  const proofText = beatenCheaper
    ? isFi
      ? `Voittaa halvemman ${isEv ? 'laturin' : 'aseman'} (${getCleanStationTitle(
          beatenCheaper.station.station
        )}, ${formatPriceNum(
          beatenCheaper.station.effectivePrice,
          lang
        )} ${unitPriceLbl}, ${formatKm(
          beatenCheaper.station.distanceKm,
          lang
        )}): säästät ${formatEur(beatenCheaper.netSavedByWinnerEur, lang)} ajokuluissa.`
      : `Beats cheaper ${formatPriceNum(
          beatenCheaper.station.effectivePrice,
          lang
        )} ${unitPriceLbl} ${isEv ? 'charger' : 'price'} at ${getCleanStationTitle(
          beatenCheaper.station.station
        )} (${formatKm(
          beatenCheaper.station.distanceKm,
          lang
        )}), saving ${formatEur(beatenCheaper.netSavedByWinnerEur, lang)} after ${
          isEv ? 'driving costs' : 'detour fuel'
        }.`
    : isFi
    ? `Edullisin kokonaishinta lähellä, kun mukana on edestakaisen ajon ${isEv ? 'ajokulu' : 'polttoaine'} (${formatEur(
        item.detourFuelCostEur,
        lang
      )}).`
    : `Lowest total cost nearby, with the ${isEv ? 'driving cost' : 'fuel'} for the round trip (${formatEur(
        item.detourFuelCostEur,
        lang
      )}) included.`;

  return (
    <section
      aria-label={t.topPickLabel}
      className={`px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 ${
        isSimple ? 'py-5 space-y-4' : 'py-3.5 space-y-3'
      }`}
    >
      {/* Timing cue from Radar — petrol weekly cycle only (not EV charging) */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[var(--accent-text)] shrink-0">
          {t.topPickLabel}
          {isEv ? ` · ${evChargeMode}` : ''}
        </span>
        {!isEv && radar.hasLiveData && (
          <span className="inline-flex items-center gap-1.5 min-w-0 text-xs font-medium text-[var(--text-secondary)]">
            <span className={`w-2 h-2 rounded-full shrink-0 ${radarDotClass}`} />
            <span className="truncate">{radarHint}</span>
          </span>
        )}
      </div>

      {/* Main station + big legible price */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <ChainBadge brand={station.brand} stationName={station.name} size="md" />
            <div className="min-w-0">
              <h2
                className={`font-bold text-[var(--text-primary)] leading-tight truncate ${
                  isSimple ? 'text-[19px]' : 'text-[17px]'
                }`}
              >
                {displayTitle}
              </h2>
              <p className="text-[13px] text-[var(--text-secondary)] mt-0.5 truncate">
                {locationText}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 mt-2.5 text-[13px] font-medium text-[var(--text-primary)] flex-wrap">
            <span>{t.minDrive(mins)}</span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
            <span className="font-telemetry text-[var(--text-secondary)]">
              {formatKm(item.distanceKm, lang)}
            </span>
            {isEv && item.evPowerKw && (
              <>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span className="font-telemetry font-semibold text-[var(--accent-text)]">
                  {evChargeMode} {item.evPowerKw} kW
                </span>
              </>
            )}
            {isEv && item.evChargeMinutes && (
              <>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span className="font-telemetry text-[var(--text-secondary)]">
                  ~{item.evChargeMinutes} min
                </span>
              </>
            )}
            {plainLoyalty && discountCents > 0 && (
              <>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span className="text-[var(--signal-best)] font-semibold">
                  {t.withDiscount(plainLoyalty, String(discountCents))}
                </span>
              </>
            )}
            {evFeeSummary && (
              <>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span className="font-telemetry text-[var(--signal-warn)] font-semibold">
                  {evFeeSummary}
                </span>
              </>
            )}
          </div>

          {freshness && (() => {
            const isLiveFeed = Boolean(
              station.isEvFeed && item.priceEntry?.source === 'station_feed'
            );
            const showStale = !isLiveFeed && freshness.tier === 'stale';
            const reporterTag = !isLiveFeed
              ? item.priceEntry?.reporterHandle
                ? ` · @${item.priceEntry.reporterHandle}`
                : item.priceEntry?.isGuest
                ? lang === 'fi'
                  ? ' · Vieras'
                  : ' · Guest'
                : ''
              : '';
            return (
              <div
                className={`inline-flex items-center gap-1 mt-1.5 text-[12px] font-medium ${
                  showStale
                    ? 'text-[var(--signal-warn)] font-semibold'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                <Clock size={12} weight={showStale ? 'bold' : 'regular'} className="shrink-0" />
                <span>
                  {isLiveFeed
                    ? `Fintraffic Live · ${freshness.relative}`
                    : `${freshness.updatedLabel}${freshness.staleNote ? ` · ${freshness.staleNote}` : ''}${reporterTag}`}
                </span>
              </div>
            );
          })()}
        </div>

        <div className="text-right shrink-0">
          <div className="flex items-baseline justify-end gap-0.5 whitespace-nowrap">
            <span
              className={`font-telemetry font-extrabold leading-none text-[var(--text-primary)] ${
                isSimple ? 'text-[34px]' : 'text-[28px]'
              }`}
            >
              {formatPriceNum(item.effectivePrice, lang)}
            </span>
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              {item.fuelType === 'EV' ? '€/kWh' : '€'}
            </span>
          </div>
          {item.netSavingsVsLocalMedianEur > 0.05 && (
            <div className="text-[13px] font-bold text-[var(--signal-best)] mt-1 whitespace-nowrap">
              {t.savesAmount(formatEur(item.netSavingsVsLocalMedianEur, lang))}
            </div>
          )}
        </div>
      </div>

      {/* Plain-English Proof: Why #1 actually beats cheaper signs further away */}
      <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[var(--signal-best-bg)] border border-[var(--signal-best)]/20 text-xs text-[var(--text-primary)] leading-snug">
        <CheckCircle
          size={15}
          weight="duotone"
          className="text-[var(--signal-best)] shrink-0 mt-0.5"
        />
        <span>{proofText}</span>
      </div>

      {/* Simple Mode: Clean 3-Column Wallet Breakdown (Fill + Round Trip = Real Total) */}
      {isSimple && (
        <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] pt-0.5">
          <div className="pr-3">
            <div className="text-[12px] text-[var(--text-muted)]">
              {isEv
                ? isFi
                  ? `Lataus (${car.typicalFillLiters} kWh)`
                  : `Charge (${car.typicalFillLiters} kWh)`
                : isFi
                ? `Tankkaus (${car.typicalFillLiters} L)`
                : `Fill (${car.typicalFillLiters} L)`}
            </div>
            <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
              {formatEur(item.fillCostEur, lang)}
            </div>
          </div>

          <div className="px-3">
            <div className="text-[12px] text-[var(--text-muted)]">
              {item.detourTimeCostEur > 0
                ? isFi
                  ? 'Ajo + aika'
                  : 'Drive + time'
                : isEv
                ? isFi
                  ? 'Ajokulu'
                  : 'Round-trip drive'
                : isFi
                ? 'Ajon polttoaine'
                : 'Round-trip fuel'}
            </div>
            <div className="font-telemetry text-sm font-bold text-[var(--signal-warn)] mt-0.5 whitespace-nowrap">
              +{formatEur(item.detourFuelCostEur + item.detourTimeCostEur, lang)}
            </div>
          </div>

          <div className="pl-3">
            <div className="text-[12px] text-[var(--text-muted)]">
              {isFi ? 'Todellinen hinta' : 'Real total'}
            </div>
            <div className="font-telemetry text-sm font-bold text-[var(--signal-best)] mt-0.5 whitespace-nowrap">
              {formatEur(item.trueTotalCostEur, lang)}
            </div>
          </div>
        </div>
      )}

      {/* Clean single-row CTA: Drive there + Details + Star + Share */}
      <div className="flex items-center gap-1.5">
        <a
          href={navUrl}
          {...navLinkProps}
          className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-3.5 rounded-xl text-[14px] font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] shadow-[var(--shadow-sm)] transition-colors whitespace-nowrap"
        >
          {navApp === 'waze' ? (
            <WazeIcon className="w-4 h-4 shrink-0" />
          ) : apple ? (
            <AppleMapsIcon className="w-4 h-4 shrink-0" />
          ) : (
            <GoogleMapsIcon className="w-4 h-4 shrink-0" />
          )}
          <span>{t.driveThere}</span>
        </a>

        <button
          type="button"
          onClick={onOpenDetails}
          className="inline-flex items-center justify-center h-11 px-3.5 rounded-xl text-xs font-semibold bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          {t.details}
        </button>

        <button
          type="button"
          onClick={onToggleFavorite}
          aria-pressed={isFavorite}
          aria-label={
            isFavorite
              ? isFi
                ? 'Poista suosikeista'
                : 'Remove from favorites'
              : isFi
              ? 'Lisää suosikkeihin'
              : 'Add to favorites'
          }
          title={isFi ? 'Suosikkiasema' : 'Favorite station'}
          className={`inline-flex items-center justify-center w-10 h-11 rounded-xl border transition-colors cursor-pointer shrink-0 ${
            isFavorite
              ? 'bg-amber-400/15 border-amber-400/45 text-[var(--signal-gold)]'
              : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Star size={16} weight={isFavorite ? 'fill' : 'regular'} />
        </button>

        <button
          type="button"
          onClick={onShareDeal}
          aria-label={isEv ? (isFi ? 'Jaa halpa lataushinta' : 'Share charging deal') : isFi ? 'Jaa halpa hinta' : 'Share fuel deal'}
          title={isFi ? 'Jaa linkki kavereille' : 'Share deal link'}
          className="inline-flex items-center justify-center w-10 h-11 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
        >
          <ShareNetwork size={16} weight="regular" />
        </button>
      </div>
    </section>
  );
};
