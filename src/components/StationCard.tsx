import React from 'react';
import { Navigation, ShieldAlert } from 'lucide-react';
import { Clock, Star } from '@phosphor-icons/react';
import type { EvaluatedStation, EvChargeType } from '../types/fuel';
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

interface StationCardProps {
  item: EvaluatedStation;
  isSelected: boolean;
  isFavorite?: boolean;
  onSelect: () => void;
  onHoverChange?: (stationId: string | null) => void;
  routeMode?: boolean;
  showInlineNav?: boolean;
  proMode?: boolean;
  hideSuspiciousPrices?: boolean;
  evChargeMode?: EvChargeType;
  navApp: 'waze' | 'google';
  lang: Language;
  t: Translations;
}

export const StationCard: React.FC<StationCardProps> = ({
  item,
  isSelected,
  isFavorite = false,
  onSelect,
  onHoverChange,
  routeMode = false,
  showInlineNav = false,
  proMode = false,
  hideSuspiciousPrices = false,
  evChargeMode = 'DC',
  navApp,
  lang,
  t,
}) => {
  const { station, antiTroll, loyalty } = item;
  const hasPrice = item.hasPrice && Boolean(item.priceEntry);
  const isTroll = hasPrice && antiTroll.status === 'suspected_troll';
  const isDisputed = hasPrice && !isTroll && item.priceEntry?.status === 'disputed';
  const hasDiscount = hasPrice && loyalty.totalDiscountEurPerLiter > 0;
  const savesMoney = hasPrice && item.netSavingsVsLocalMedianEur > 0.05;
  const displayTitle = getCleanStationTitle(station);
  const locationText = getReadableStationLocation(station);
  const driveMins = estimateOneWayMinutes(routeMode ? item.detourDistanceKm / 2 : item.distanceKm);
  const plainLoyalty = getPlainLoyaltyName(loyalty.labels);
  const discountCents = Math.round(loyalty.totalDiscountEurPerLiter * 100);
  const freshness =
    hasPrice && item.priceEntry
      ? getPriceFreshness(item.priceEntry.checkedAt ?? item.priceEntry.updatedAt, lang)
      : null;

  const apple = isAppleDevice();
  const navLinkProps = getNavLinkProps();
  const nativeMapLabel = apple ? 'Apple Maps' : 'Google Maps';
  const quickNavUrl =
    navApp === 'waze'
      ? getWazeNavigationUrl(station.lat, station.lng)
      : getNativeMapsNavigationUrl(station.lat, station.lng, station.name);

  const formatRouteEta = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (lang === 'fi') return h > 0 ? `${h} t ${m} min` : `${Math.max(1, m)} min`;
    return h > 0 ? `${h}h ${m}m` : `${Math.max(1, m)}m`;
  };

  return (
    <div
      onMouseEnter={() => onHoverChange?.(station.id)}
      onMouseLeave={() => onHoverChange?.(null)}
      className={`border-b border-[var(--border-subtle)] transition-colors ${
        isSelected ? 'bg-[var(--bg-elevated)]' : 'hover:bg-[var(--bg-hover)]'
      }`}
    >
      <div className="px-4 py-3.5 space-y-1.5">
        {/* Band 1: Full-width Chain Logo + Unclipped Station Title + Big Price */}
        <button
          type="button"
          onClick={onSelect}
          className="w-full text-left flex items-center justify-between gap-2.5 cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <ChainBadge brand={station.brand} stationName={station.name} size="sm" />
            <h3 className="text-[15px] font-bold text-[var(--text-primary)] truncate">
              {displayTitle}
            </h3>
            {isFavorite && (
              <Star size={13} weight="fill" className="text-[var(--signal-gold)] shrink-0" />
            )}
          </div>

          <div className="flex items-baseline gap-0.5 shrink-0 whitespace-nowrap">
            {!hasPrice ? (
              <span className="text-[12px] font-semibold px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                {lang === 'fi' ? 'Ei hintaa' : 'No price'}
              </span>
            ) : isTroll && hideSuspiciousPrices ? (
              <span className="font-telemetry text-[18px] font-bold leading-none text-[var(--text-muted)]">
                —
              </span>
            ) : (
              <>
                <span
                  className={`font-telemetry text-[22px] font-extrabold leading-none ${
                    isTroll
                      ? 'text-[var(--signal-danger)] line-through'
                      : isDisputed
                      ? 'text-[var(--text-muted)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {formatPriceNum(item.effectivePrice, lang)}
                </span>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  {item.fuelType === 'EV' ? '€/kWh' : '€'}
                </span>
              </>
            )}
          </div>
        </button>

        {/* Band 2: Drive time, Street & Loyalty on left · Savings + 1-Tap Nav button on right */}
        <div className="flex items-end justify-between gap-2.5">
          <button
            type="button"
            onClick={onSelect}
            className="flex-1 min-w-0 text-left cursor-pointer space-y-0.5"
          >
            <div className="flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)] flex-wrap">
              {item.isBestDeal && routeMode && (
                <>
                  <span className="font-bold text-[var(--accent-text)]">{t.bestStop}</span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                </>
              )}
              {isTroll && (
                <>
                  <span className="inline-flex items-center gap-1 font-bold text-[var(--signal-danger)]">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {t.possibleTroll}
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                </>
              )}
              {isDisputed && (
                <>
                  <span className="font-semibold text-[var(--text-muted)]">
                    {item.fuelType === 'EV'
                      ? lang === 'fi'
                        ? 'Tarkista laturilta'
                        : 'Check at charger'
                      : lang === 'fi'
                      ? 'Tarkista taulusta'
                      : 'Check the sign'}
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                </>
              )}
              {routeMode ? (
                <>
                  {typeof item.routeProgressKm === 'number' && (
                    <>
                      <span className="font-semibold text-[var(--text-primary)] font-telemetry">
                        {t.routeAtKm(
                          lang === 'fi'
                            ? `${Math.round(item.routeProgressKm)} km`
                            : `${Math.round(item.routeProgressKm)} km`
                        )}
                      </span>
                      {typeof item.routeEtaMinutes === 'number' && (
                        <>
                          <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                          <span className="font-telemetry">
                            {formatRouteEta(item.routeEtaMinutes)}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                    </>
                  )}
                  <span className="font-telemetry">
                    {t.routeOffHighway(formatKm(item.detourDistanceKm / 2, lang))}
                  </span>
                </>
              ) : (
                <>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {t.minDrive(driveMins)}
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="font-telemetry">{formatKm(item.distanceKm, lang)}</span>
                </>
              )}
              {freshness && (
                <>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  {station.isEvFeed && item.priceEntry?.source === 'station_feed' ? (
                    <span
                      className="inline-flex items-center gap-1 text-[12px] whitespace-nowrap text-[var(--text-muted)]"
                      title={`Fintraffic Digitraffic · ${freshness.updatedLabel}`}
                    >
                      <Clock size={11} weight="regular" />
                      <span>{freshness.relative}</span>
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 text-[12px] whitespace-nowrap ${
                        freshness.tier === 'stale'
                          ? 'text-[var(--signal-warn)] font-semibold'
                          : 'text-[var(--text-muted)]'
                      }`}
                      title={
                        freshness.staleNote
                          ? `${freshness.updatedLabel} · ${freshness.staleNote}`
                          : freshness.updatedLabel
                      }
                    >
                      <Clock size={11} weight={freshness.tier === 'stale' ? 'bold' : 'regular'} />
                      <span>
                        {freshness.relative}
                        {freshness.tier === 'stale' ? (lang === 'fi' ? ' · vanha?' : ' · old?') : ''}
                      </span>
                    </span>
                  )}
                </>
              )}
            </div>

            <div className="text-[12.5px] text-[var(--text-secondary)] truncate">
              {locationText}
            </div>

            <div className="text-xs truncate">
              {item.isDetourTrap && !isTroll ? (
                <span className="font-semibold text-[var(--signal-warn)]">
                  {proMode && typeof item.detourTrapLossEur === 'number'
                    ? lang === 'fi'
                      ? `Liian kaukana · häviät ${formatEur(item.detourTrapLossEur, lang)}`
                      : `Too far · loses ${formatEur(item.detourTrapLossEur, lang)}`
                    : t.tooFar}
                </span>
              ) : plainLoyalty && discountCents > 0 ? (
                <span className="text-[var(--text-muted)]">
                  {t.withDiscount(plainLoyalty, String(discountCents))}
                  {routeMode && station.perks.includes('shop_cafe')
                    ? ` · ${t.perkShorts.shop_cafe}`
                    : routeMode && station.perks.includes('ev_fast')
                    ? ` · ${t.perkShorts.ev_fast}`
                    : ''}
                </span>
              ) : station.isEvFeed && item.fuelType === 'EV' ? (
                <span className="text-[var(--text-muted)]">
                  {(evChargeMode === 'AC'
                    ? [
                        station.evAcMaxKw ? `AC ${station.evAcMaxKw} kW` : 'AC',
                        (station.evAcConnectors ?? station.evConnectors)
                          ? `${station.evAcConnectors ?? station.evConnectors} ${
                              lang === 'fi' ? 'pist.' : 'pts'
                            }`
                          : null,
                        station.evDcPriceEur
                          ? `DC ${formatPriceNum(station.evDcPriceEur, lang)} €`
                          : null,
                      ]
                    : [
                        station.evMaxKw ? `DC ${station.evMaxKw} kW` : 'DC',
                        station.evConnectors
                          ? `${station.evConnectors} ${lang === 'fi' ? 'pist.' : 'pts'}`
                          : null,
                        station.evAcPriceEur
                          ? `AC ${formatPriceNum(station.evAcPriceEur, lang)} €`
                          : null,
                      ]
                  )
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              ) : (
                <span className="text-[var(--text-muted)] bt-hide-easy">
                  {[
                    station.perks.includes('24_7') ? t.perkShorts['24_7'] : null,
                    station.perks.includes('touchless_wash')
                      ? t.perkShorts.touchless_wash
                      : station.perks.includes('car_wash')
                      ? t.perkShorts.car_wash
                      : null,
                    station.perks.includes('ev_fast') ? t.perkShorts.ev_fast : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </div>

            {proMode && hasPrice && !isTroll && (
              <div className="flex items-center gap-1.5 text-[12px] font-telemetry text-[var(--text-muted)] pt-0.5 truncate">
                <span>
                  {formatEur(item.fillCostEur, lang)} +{' '}
                  {formatEur(item.detourFuelCostEur + item.detourTimeCostEur, lang)}{' '}
                  {lang === 'fi' ? 'ajo' : 'drive'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--text-secondary)]">
                  {antiTroll.score}/100
                </span>
              </div>
            )}
          </button>

          {/* Right cluster: struck pump price + savings + 1-tap nav icon */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="text-right">
              {hasDiscount && !isTroll && (
                <div className="text-[12px] font-telemetry text-[var(--text-muted)] whitespace-nowrap bt-hide-easy">
                  <span className="line-through">{formatPriceNum(item.pumpPrice, lang)}</span>
                </div>
              )}
              {hasPrice && !isTroll && !item.isDetourTrap && (
                <div
                  className={`text-xs font-semibold whitespace-nowrap ${
                    savesMoney
                      ? 'text-[var(--signal-best)]'
                      : 'text-[var(--text-muted)] bt-hide-easy'
                  }`}
                >
                  {savesMoney
                    ? t.savesAmount(formatEur(item.netSavingsVsLocalMedianEur, lang))
                    : item.fuelType === 'EV'
                    ? `${formatEur(item.fillCostEur + item.detourFuelCostEur, lang)} ${
                        lang === 'fi' ? 'lataus' : 'charge'
                      }`
                    : t.fillCost(formatEur(item.fillCostEur + item.detourFuelCostEur, lang))}
                </div>
              )}
            </div>

            {!isTroll && !showInlineNav && (
              <a
                href={quickNavUrl}
                {...navLinkProps}
                aria-label={t.navigateAria(station.name)}
                title={`${t.driveThere} (${navApp === 'waze' ? 'Waze' : nativeMapLabel})`}
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--btn-primary-bg)] text-[var(--text-primary)] hover:text-[var(--btn-primary-fg)] border border-[var(--border-subtle)] transition-colors shrink-0"
              >
                <Navigation className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Inline Waze / Google Maps buttons for #1 Route Stop */}
      {showInlineNav && !isTroll && (
        <div className="px-4 pb-3.5 pt-0.5 flex items-center gap-2">
          <a
            href={getWazeNavigationUrl(station.lat, station.lng)}
            {...navLinkProps}
            className="flex-1 inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] transition-colors"
          >
            <WazeIcon className="w-3.5 h-3.5" />
            <span>Waze</span>
          </a>
          <a
            href={getNativeMapsNavigationUrl(station.lat, station.lng, station.name)}
            {...navLinkProps}
            className="flex-1 inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg text-xs font-bold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] transition-colors whitespace-nowrap"
          >
            {apple ? (
              <AppleMapsIcon className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <GoogleMapsIcon className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{nativeMapLabel}</span>
          </a>
        </div>
      )}
    </div>
  );
};
