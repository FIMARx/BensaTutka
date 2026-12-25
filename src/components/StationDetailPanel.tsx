import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Clock,
  Copy,
  PencilLine,
  ShieldAlert,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  FUEL_LABELS,
  PERK_META,
  type CarProfile,
  type EvaluatedStation,
  type FuelType,
  type StationPerk,
} from '../types/fuel';
import {
  formatDecimal,
  formatEur,
  formatKm,
  formatPriceNum,
  formatRelativeTime,
  getPriceFreshness,
  type Language,
  type Translations,
} from '../i18n/translations';
import { estimateOneWayMinutes } from '../engine/stationDisplay';
import { useLayout } from '../hooks/useLayout';
import { getEffectiveConsumption } from '../engine/fuelMath';
import { carTitle } from '../engine/garageForms';
import {
  getAppleMapsNavigationUrl,
  getGoogleMapsNavigationUrl,
  getWazeNavigationUrl,
  isAppleDevice,
} from '../services/externalGeo';
import { Crown, GasPump, NavigationArrow, ShareNetwork, Star } from '@phosphor-icons/react';
import type { StationMayorStatus } from '../engine/gamification';
import { AppleMapsIcon, ChainBadge, GoogleMapsIcon, WazeIcon } from './BrandIcons';
import { RankCrest } from './RankBadges';

interface StationDetailPanelProps {
  item: EvaluatedStation;
  car: CarProfile;
  routeMode: boolean;
  navApp: 'waze' | 'google';
  isFavorite: boolean;
  /** null while the crowns are not known yet */
  mayor: StationMayorStatus | null;
  isSignedIn: boolean;
  /** Drivers cannot vote on a price that they reported themselves */
  isOwnPrice: boolean;
  hasRatedPrice: boolean;
  lang: Language;
  t: Translations;
  onClose: () => void;
  onToggleFavorite: (stationId: string) => void;
  onShareDeal: (item: EvaluatedStation) => void;
  onQuickLogFillUp: (item: EvaluatedStation) => Promise<void>;
  onSelectFuelType: (fuel: FuelType) => void;
  onVote: (stationId: string, vote: 'accurate' | 'wrong') => Promise<void>;
  onOpenReport: (stationId: string) => void;
  onToggleStationPerk: (stationId: string, perk: StationPerk) => Promise<void>;
}

function compactDiscountLabels(labels: string[], lang: Language): string {
  const unit = lang === 'fi' ? ' snt' : 'c';
  return labels
    .map((raw) => {
      let s = raw
        .replace(/\s*c\/L/gi, unit)
        .replace(/\s*-(?=\d)/g, ' -')
        .replace(/\(\s*-/g, '(-')
        .trim();
      if (lang === 'fi') {
        s = s.replace(/(\d)\.(\d)/g, '$1,$2');
      }
      return s;
    })
    .join(' · ');
}

export const StationDetailPanel: React.FC<StationDetailPanelProps> = ({
  item,
  car,
  routeMode,
  navApp,
  isFavorite,
  mayor,
  isSignedIn,
  isOwnPrice,
  hasRatedPrice,
  lang,
  t,
  onClose,
  onToggleFavorite,
  onShareDeal,
  onQuickLogFillUp,
  onSelectFuelType,
  onVote,
  onOpenReport,
  onToggleStationPerk,
}) => {
  const { station, antiTroll, loyalty, priceEntry } = item;
  const hasPrice = item.hasPrice && Boolean(priceEntry);
  /** On a phone the two things a driver does here stand in the footer, in reach of the thumb. */
  const onPhone = useLayout() !== 'wide';
  const [editingPerks, setEditingPerks] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [busy, setBusy] = useState(false);

  /** One request at a time: a second tap while waiting would vote or log twice. */
  const run = async (action: Promise<void>) => {
    setBusy(true);
    try {
      await action;
    } finally {
      setBusy(false);
    }
  };

  const isTroll = hasPrice && antiTroll.status === 'suspected_troll';
  const isCaution = hasPrice && antiTroll.status === 'caution';
  const apple = isAppleDevice();
  const driveMins = estimateOneWayMinutes(routeMode ? item.detourDistanceKm / 2 : item.distanceKm);

  const wazeUrl = getWazeNavigationUrl(station.lat, station.lng);
  const nativeMapUrl = apple
    ? getAppleMapsNavigationUrl(station.lat, station.lng, station.name)
    : getGoogleMapsNavigationUrl(station.lat, station.lng, station.name);
  const nativeMapLabel = apple ? 'Apple Maps' : 'Google Maps';

  const wazePrimary = navApp === 'waze';
  const headerBtnCls =
    'inline-flex items-center justify-center w-11 h-11 wide:w-8 wide:h-8 rounded-lg transition-colors cursor-pointer';
  const primaryBtnCls =
    'inline-flex items-center justify-center gap-2 h-11 px-3 rounded-xl font-bold text-[13px] whitespace-nowrap bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] transition-colors';
  const secondaryBtnCls =
    'inline-flex items-center justify-center gap-2 h-11 px-3 rounded-xl font-bold text-[13px] whitespace-nowrap bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] transition-colors';

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(`${station.name}, ${station.address}`);
      setCopiedAddr(true);
      window.setTimeout(() => setCopiedAddr(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const signedMedianCents = `${antiTroll.deviationEur >= 0 ? '+' : '−'}${formatDecimal(
    Math.abs(antiTroll.deviationEur * 100),
    1,
    lang
  )}`;
  const comparison =
    antiTroll.medianOf === 'local'
      ? t.vsNearbyMedian(signedMedianCents)
      : antiTroll.medianOf === 'national'
      ? t.vsNationalMedian(signedMedianCents)
      : null;
  const priceOrigin = isOwnPrice
    ? lang === 'fi'
      ? 'Oma ilmoituksesi'
      : 'Your report'
    : priceEntry?.source === 'station_feed'
    ? lang === 'fi'
      ? 'Aiempi hinta palautettu'
      : 'Earlier price restored'
    : null;

  const deltaEur = item.netSavingsVsLocalMedianEur;
  const savesClearly = deltaEur > 0.05;
  const costsMoreClearly = deltaEur < -0.05;

  return (
    <aside
      aria-label={`${station.name} · ${t.details}`}
      className="flex flex-col h-full bg-[var(--bg-surface)] text-[var(--text-primary)] overflow-hidden"
    >
      {/* Top Pinned Header */}
      <div className="shrink-0 flex items-start justify-between gap-2.5 pl-4 pr-2 pb-2.5 wide:px-4 wide:py-3.5 pt-2 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)]">
        <div className="min-w-0 flex items-start gap-2.5 flex-1">
          <div className="mt-0.5 shrink-0 sideways:hidden">
            <ChainBadge brand={station.brand} size="md" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[16px] font-bold tracking-tight leading-snug break-words">
              {station.name}
            </h2>
            <div className="flex items-center gap-1 mt-0.5">
              <p className="text-xs text-[var(--text-secondary)] break-words">{station.address}</p>
              <button
                type="button"
                onClick={() => void handleCopyAddress()}
                aria-label={copiedAddr ? t.addressCopied : t.copyAddress}
                title={copiedAddr ? t.addressCopied : t.copyAddress}
                className="hidden wide:inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
              >
                {copiedAddr ? (
                  <Check className="w-3.5 h-3.5 text-[var(--signal-best)]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] mt-0.5 whitespace-nowrap">
              <span className="font-semibold text-[var(--text-primary)]">
                {routeMode
                  ? t.offRouteDetour(formatKm(item.detourDistanceKm, lang))
                  : t.minDrive(driveMins)}
              </span>
              {!routeMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-telemetry">{formatKm(item.distanceKm, lang)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center wide:gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onToggleFavorite(station.id)}
            aria-pressed={isFavorite}
            aria-label={lang === 'fi' ? 'Suosikkiasema' : 'Favorite station'}
            title={lang === 'fi' ? 'Suosikkiasema' : 'Favorite station'}
            className={`${headerBtnCls} ${
              isFavorite
                ? 'text-[var(--signal-gold)] bg-amber-400/12'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <Star size={16} weight={isFavorite ? 'fill' : 'regular'} />
          </button>

          <button
            type="button"
            onClick={() => onShareDeal(item)}
            aria-label={lang === 'fi' ? 'Jaa tarjous' : 'Share deal'}
            title={lang === 'fi' ? 'Jaa linkki kavereille' : 'Share deal link'}
            className={`${headerBtnCls} text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]`}
          >
            <ShareNetwork size={16} weight="regular" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className={`${headerBtnCls} text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]`}
            aria-label={t.closePanel}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
        {/* Price + Smart Platform-Adaptive Navigation */}
        <section className="px-4 py-3 wide:py-4 space-y-3.5">
          {isTroll && (
            <div className="p-3 rounded-xl bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-xs space-y-1">
              <div className="flex items-center gap-1.5 text-[var(--signal-danger)] font-bold">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{t.trollQuarantinedTitle}</span>
              </div>
              <p className="text-[var(--text-secondary)]">{t.trollQuarantinedHint}</p>
            </div>
          )}

          {item.isDetourTrap && item.detourTrapReason && !isTroll && (
            <div className="p-3 rounded-xl bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-xs space-y-1">
              <div className="flex items-center gap-1.5 text-[var(--signal-warn)] font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{t.detourTrapTitle}</span>
              </div>
              <p className="text-[var(--text-secondary)]">{item.detourTrapReason}</p>
            </div>
          )}

          {hasPrice && priceEntry ? (
            <>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {t.yourPriceLabel(FUEL_LABELS[item.fuelType].short)}
                  </div>
                  <div className="flex items-baseline gap-1 mt-0.5 whitespace-nowrap">
                    <span
                      className={`font-telemetry text-[34px] font-extrabold leading-none ${
                        isTroll
                          ? 'text-[var(--signal-danger)] line-through'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {formatPriceNum(item.effectivePrice, lang)}
                    </span>
                    <span className="text-sm font-semibold text-[var(--text-muted)]">€/L</span>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-[var(--text-muted)]">{t.pumpSignLabel}</div>
                  <div className="font-telemetry text-[15px] font-semibold text-[var(--text-secondary)] whitespace-nowrap mt-0.5">
                    {formatPriceNum(item.pumpPrice, lang)} €/L
                  </div>
                  {(() => {
                    const freshness = getPriceFreshness(priceEntry.updatedAt, lang);
                    return (
                      <div
                        className={`inline-flex items-center justify-end gap-1 text-[12px] mt-0.5 whitespace-nowrap ${
                          freshness.tier === 'stale'
                            ? 'text-[var(--signal-warn)] font-semibold'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>
                          {freshness.updatedLabel}
                          {freshness.staleNote ? ` · ${freshness.staleNote}` : ''}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {loyalty.labels.length > 0 && (
                <div className="inline-flex items-center max-w-full px-2.5 py-1 rounded-lg bg-[var(--signal-best-bg)] text-[12px] font-semibold text-[var(--signal-best)] truncate">
                  <span className="truncate">{compactDiscountLabels(loyalty.labels, lang)}</span>
                </div>
              )}
            </>
          ) : (
            <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2.5">
              <div>
                <div className="text-sm font-bold text-[var(--text-primary)]">
                  {lang === 'fi'
                    ? `${FUEL_LABELS[item.fuelType].short}-hintaa ei vielä ilmoitettu`
                    : `No ${FUEL_LABELS[item.fuelType].short} price reported yet`}
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {lang === 'fi'
                    ? 'Ajatko tästä ohi? Ilmoita ensimmäinen tolppahinta ja ansaitse vähintään +53 XP.'
                    : 'Passing by? Report the first pump sign price and earn at least +53 XP.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenReport(station.id)}
                className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold bg-[var(--accent-primary)] hover:brightness-110 text-[var(--on-accent)] transition cursor-pointer"
              >
                <PencilLine className="w-3.5 h-3.5" />
                <span>
                  {lang === 'fi' ? 'Ilmoita ensimmäinen hinta' : 'Report first price'}
                </span>
              </button>
            </div>
          )}

          {/* Platform-Adaptive 2-Button Navigation (Apple -> Waze + Apple Maps; Android/Desktop -> Waze + Google Maps) */}
          {!onPhone && (
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <a
              href={wazeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={wazePrimary ? primaryBtnCls : secondaryBtnCls}
            >
              <WazeIcon className="w-4 h-4 shrink-0" />
              <span>Waze</span>
            </a>

            <a
              href={nativeMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={wazePrimary ? secondaryBtnCls : primaryBtnCls}
            >
              {apple ? (
                <AppleMapsIcon className="w-4 h-4 shrink-0" />
              ) : (
                <GoogleMapsIcon className="w-4 h-4 shrink-0" />
              )}
              <span>{nativeMapLabel}</span>
            </a>
          </div>
          )}
          {onPhone && hasPrice && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(onQuickLogFillUp(item))}
              className="w-full inline-flex items-center justify-center gap-2 h-11 px-3 rounded-xl text-[13px] font-semibold bg-[var(--signal-best-bg)] text-[var(--signal-best)] cursor-pointer disabled:opacity-50"
            >
              <GasPump size={17} weight="duotone" />
              <span>{lang === 'fi' ? 'Tankkasin tästä' : 'I filled up here'}</span>
            </button>
          )}
        </section>

        {/* Human Cost Breakdown + Verdict (shown once a live price exists) */}
        {hasPrice && (
        <section className="px-4 py-4 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-bold text-[var(--text-primary)]">
              {t.costSectionTitle}
            </h3>
            <span className="text-[12px] text-[var(--text-muted)] truncate">
              {carTitle(car, lang)}
            </span>
          </div>

          <dl className="space-y-1 text-xs">
            <div className="flex justify-between py-1">
              <dt className="text-[var(--text-secondary)]">
                {t.fuelCostRow(car.typicalFillLiters, formatPriceNum(item.effectivePrice, lang))}
              </dt>
              <dd className="font-telemetry font-semibold whitespace-nowrap">
                {formatEur(item.fillCostEur, lang)}
              </dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="text-[var(--text-secondary)]">
                {routeMode
                  ? t.detourFuelRow(
                      formatKm(item.detourDistanceKm, lang),
                      formatDecimal(getEffectiveConsumption(car), 1, lang)
                    )
                  : t.roundTripRow(
                      formatKm(item.detourDistanceKm, lang),
                      formatDecimal(getEffectiveConsumption(car), 1, lang)
                    )}
              </dt>
              <dd className="font-telemetry font-semibold text-[var(--signal-warn)] whitespace-nowrap">
                +{formatEur(item.detourFuelCostEur, lang)}
              </dd>
            </div>
            {item.detourTimeCostEur > 0 && (
              <div className="flex justify-between py-1">
                <dt className="text-[var(--text-secondary)]">
                  {t.driveTimeRow(item.detourMinutes, formatEur(car.hourlyTimeValueEur, lang))}
                </dt>
                <dd className="font-telemetry font-semibold text-[var(--text-secondary)] whitespace-nowrap">
                  +{formatEur(item.detourTimeCostEur, lang)}
                </dd>
              </div>
            )}
            <div className="flex justify-between pt-2 mt-1 border-t border-[var(--border-subtle)] text-sm font-bold">
              <dt>{t.trueTotalRow}</dt>
              <dd className="font-telemetry whitespace-nowrap">
                {formatEur(item.trueTotalCostEur, lang)}
              </dd>
            </div>
          </dl>

          {!isTroll && antiTroll.medianOf === 'local' && (
            <div
              className={`px-3 py-2 rounded-lg text-xs font-semibold ${
                savesClearly
                  ? 'bg-[var(--signal-best-bg)] text-[var(--signal-best)]'
                  : costsMoreClearly
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
              }`}
            >
              {savesClearly
                ? t.verdictSaves(formatEur(deltaEur, lang))
                : costsMoreClearly
                ? t.verdictCostsMore(formatEur(Math.abs(deltaEur), lang))
                : t.verdictAverage}
            </div>
          )}
        </section>
        )}

        {/* Calm Price Verification Strip + King of the Pump Turf Strip */}
        <section className="px-4 py-3.5 space-y-2.5">
          {hasPrice && priceEntry && (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold min-w-0">
                  {isTroll ? (
                    <ShieldAlert className="w-4 h-4 text-[var(--signal-danger)] shrink-0" />
                  ) : isCaution ? (
                    <AlertTriangle className="w-4 h-4 text-[var(--signal-warn)] shrink-0" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-[var(--signal-best)] shrink-0" />
                  )}
                  <span className="truncate">
                    {isTroll
                      ? t.trollQuarantinedTitle
                      : isCaution
                      ? t.cautionPriceTitle
                      : t.verifiedPriceTitle}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-[12px] text-[var(--text-muted)] shrink-0">
                  {priceEntry.photoVerified && (
                    <span className="inline-flex items-center gap-1 text-[var(--signal-best)] font-semibold">
                      <Camera className="w-3 h-3" />
                      <span>{t.photoOcrBadge}</span>
                    </span>
                  )}
                  <span>{formatRelativeTime(priceEntry.updatedAt, lang)}</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
                <span className="truncate">
                  {comparison && (
                    <span className="font-telemetry font-semibold text-[var(--text-primary)]">
                      {comparison}
                    </span>
                  )}
                  {comparison && priceOrigin && ' · '}
                  {priceOrigin}
                </span>
                <span className="font-telemetry text-[12px] text-[var(--text-muted)] shrink-0">
                  {antiTroll.score}/100
                </span>
              </div>

              {(isTroll || isCaution) && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${antiTroll.score}%`,
                        backgroundColor: isTroll ? 'var(--signal-danger)' : 'var(--signal-warn)',
                      }}
                    />
                  </div>
                  {antiTroll.reasons.map((reason) => (
                    <p key={reason} className="text-[12px] text-[var(--text-muted)]">
                      • {reason}
                    </p>
                  ))}
                </div>
              )}

              {isOwnPrice ? (
                <p className="text-[12px] text-[var(--text-muted)]">
                  {lang === 'fi'
                    ? 'Tämä on oma ilmoituksesi. Muut kuljettajat voivat vahvistaa sen.'
                    : 'This is your own report. Other drivers can confirm it.'}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={busy || hasRatedPrice}
                    onClick={() => void run(onVote(station.id, 'accurate'))}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <ThumbsUp className="w-3.5 h-3.5 text-[var(--signal-best)]" />
                    <span>{t.accurateBtn(priceEntry.confirmations)}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || hasRatedPrice}
                    onClick={() => void run(onVote(station.id, 'wrong'))}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <ThumbsDown className="w-3.5 h-3.5 text-[var(--signal-danger)]" />
                    <span>{t.wrongBtn(priceEntry.flags)}</span>
                  </button>
                  {hasRatedPrice && (
                    <p className="col-span-2 text-[12px] text-[var(--text-muted)]">
                      {lang === 'fi' ? 'Olet arvioinut tämän hinnan. Kiitos!' : 'You have rated this price. Thank you!'}
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          {/* King of the Pump / Station Mayor Turf Strip */}
          {mayor && (
            <div className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
              <div className="flex items-center gap-2 min-w-0">
                <RankCrest tier={mayor.mayorTier.id} size={24} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-bold text-[var(--text-primary)]">
                    <Crown size={12} weight="fill" className="text-[var(--signal-gold)] shrink-0" />
                    <span className="truncate">
                      {mayor.isUserMayor
                        ? lang === 'fi'
                          ? 'Hallitset tätä asemaa!'
                          : 'You rule this station!'
                        : mayor.isUnclaimed
                        ? lang === 'fi'
                          ? 'Aseman kruunu vapaa'
                          : 'Station Crown unclaimed'
                        : lang === 'fi'
                        ? `Aseman kuningas: ${mayor.mayorTier.nameFi}-tason kuski`
                        : `Station King: ${mayor.mayorTier.nameEn} driver`}
                    </span>
                  </div>
                  <div className="text-[12px] text-[var(--text-muted)]">
                    {mayor.isUserMayor
                      ? lang === 'fi'
                        ? `${mayor.mayorUpdates} ${mayor.mayorUpdates === 1 ? 'päivitys' : 'päivitystä'} · puolusta kruunuasi`
                        : `${mayor.mayorUpdates} ${mayor.mayorUpdates === 1 ? 'update' : 'updates'} · defend your crown`
                      : mayor.isUnclaimed
                      ? lang === 'fi'
                        ? 'Eniten päivityksiä tehnyt saa kruunun'
                        : 'The most updates win the crown'
                      : lang === 'fi'
                      ? `${mayor.mayorUpdates} ${mayor.mayorUpdates === 1 ? 'päivitys' : 'päivitystä'} · ${mayor.updatesNeededToClaim} lisää kruunuun`
                      : `${mayor.mayorUpdates} ${mayor.mayorUpdates === 1 ? 'update' : 'updates'} · ${mayor.updatesNeededToClaim} more to take the crown`}
                  </div>
                </div>
              </div>

              {!mayor.isUserMayor && (
                <button
                  type="button"
                  onClick={() => onOpenReport(station.id)}
                  className="px-2.5 h-7 rounded-lg text-[12px] font-bold bg-[var(--accent-primary-soft)] text-[var(--accent-text)] border border-[var(--accent-primary)]/35 hover:brightness-110 transition cursor-pointer shrink-0"
                >
                  {mayor.isUnclaimed
                    ? lang === 'fi'
                      ? 'Lunasta'
                      : 'Claim'
                    : lang === 'fi'
                    ? 'Haasta'
                    : 'Challenge'}
                </button>
              )}
            </div>
          )}
        </section>

        {/* Interactive All Pump Grades + Station Services */}
        <section className="px-4 py-4 space-y-4">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--text-primary)]">
                {t.allPumpGradesTitle}
              </h3>
              <span className="text-[12px] text-[var(--text-muted)]">{t.tapToSwitchFuel}</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(FUEL_LABELS) as FuelType[]).map((f) => {
                const entry = station.prices[f];
                const isActive = f === item.fuelType;
                return (
                  <button
                    key={f}
                    type="button"
                    disabled={!entry}
                    onClick={() => entry && onSelectFuelType(f)}
                    aria-pressed={isActive}
                    className={`flex items-center justify-between px-3 h-10 rounded-lg text-xs border transition-colors ${
                      isActive
                        ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)] font-bold cursor-pointer'
                        : entry
                        ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer'
                        : 'bg-[var(--bg-elevated)]/40 border-[var(--border-subtle)]/60 text-[var(--text-muted)] opacity-55 cursor-not-allowed'
                    }`}
                  >
                    <span className="font-semibold">{FUEL_LABELS[f].short}</span>
                    <span className="font-telemetry font-bold">
                      {entry ? `${formatPriceNum(entry.price, lang)} €` : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-[var(--text-primary)]">
                {t.stationPerksTitle}
              </h4>
              <button
                type="button"
                onClick={() => setEditingPerks((v) => !v)}
                className="text-[12px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                {editingPerks ? t.doneLabel : t.verifyPerks}
              </button>
            </div>

            {editingPerks ? (
              <div className="space-y-2">
                <p className="text-[12px] text-[var(--text-muted)]">{t.perksEditHint}</p>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(PERK_META) as StationPerk[]).map((perk) => {
                    const active = station.perks.includes(perk);
                    return (
                      <button
                        key={perk}
                        type="button"
                        aria-pressed={active}
                        disabled={busy}
                        onClick={() => void run(onToggleStationPerk(station.id, perk))}
                        className={`inline-flex items-center gap-1 px-2.5 h-7 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
                          active
                            ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] border-[var(--btn-primary-bg)]'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        <span>{t.perkLabels[perk]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : station.perks.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {station.perks.map((p) => (
                  <span
                    key={p}
                    className="inline-flex items-center px-2.5 py-1 rounded-lg text-[12px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                  >
                    {t.perkLabels[p]}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">{t.noPerksListed}</p>
            )}
          </div>
        </section>
      </div>

      {/* Pinned Bottom Action Footer */}
      <div className="shrink-0 px-4 py-3 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] flex items-center gap-2">
        {onPhone && (
          <>
            <button type="button" onClick={() => onOpenReport(station.id)} className={`flex-1 h-12 ${secondaryBtnCls}`}>
              <PencilLine className="w-4 h-4 shrink-0" />
              <span>{lang === 'fi' ? 'Tarkista hinnat' : 'Check prices'}</span>
            </button>
            <a
              href={wazePrimary ? wazeUrl : nativeMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex-1 h-12 ${primaryBtnCls}`}
            >
              <NavigationArrow size={17} weight="fill" className="shrink-0" />
              <span>{lang === 'fi' ? 'Aja' : 'Drive'}</span>
            </a>
          </>
        )}
        {!onPhone && hasPrice && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(onQuickLogFillUp(item))}
            title={`${lang === 'fi' ? 'Kirjaa tankkaus Autotalliin' : 'Log this fill-up in Garage'}${
              isSignedIn ? ' (+15 XP)' : ''
            }`}
            className="inline-flex items-center justify-center gap-1.5 h-11 px-3 rounded-xl text-xs font-bold bg-[var(--signal-best-bg)] hover:brightness-110 text-[var(--signal-best)] border border-[var(--signal-best)]/30 transition cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50"
          >
            <GasPump size={15} weight="duotone" />
            <span>{lang === 'fi' ? 'Tankkasin' : 'Log fill-up'}</span>
          </button>
        )}

        {!onPhone && (
        <button
          type="button"
          onClick={() => onOpenReport(station.id)}
          className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-3.5 rounded-xl text-xs font-bold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] transition-colors cursor-pointer truncate"
        >
          <PencilLine className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t.updatePriceCta}</span>
        </button>
        )}
      </div>
    </aside>
  );
};
