import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  Clock,
  Copy,
  ImagePlus,
  Loader2,
  PencilLine,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  EXTRA_FUELS,
  fuelPriceUnit,
  fuelShortLabel,
  isCngOnlyStation,
  PERK_META,
  PRIMARY_FUELS,
  type CarProfile,
  type EvaluatedStation,
  type EvChargeType,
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
  getNavLinkProps,
  getWazeNavigationUrl,
  isAppleDevice,
} from '../services/externalGeo';
import { Crown, GasPump, NavigationArrow, ShareNetwork, Star } from '@phosphor-icons/react';
import type { StationMayorStatus } from '../engine/gamification';
import { AppleMapsIcon, ChainBadge, GoogleMapsIcon, WazeIcon } from './BrandIcons';
import {
  fetchStationPhoto,
  removeStationPhoto,
  uploadStationPhoto,
  type StationPhotoRecord,
} from '../services/stationPhotosDb';
import { LazyTab } from './LazyTab';
import { PAGES } from './pages';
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
  /** Drivers cannot confirm their own price, though they can always update it */
  isOwnPrice: boolean;
  evChargeMode?: EvChargeType;
  onSelectEvChargeMode?: (mode: EvChargeType) => void;
  lang: Language;
  t: Translations;
  onClose: () => void;
  onToggleFavorite: (stationId: string) => void;
  onShareDeal: (item: EvaluatedStation) => void;
  onQuickLogFillUp: (item: EvaluatedStation) => Promise<void>;
  onSelectFuelType: (fuel: FuelType) => void;
  onOpenReport: (stationId: string) => void;
  onToggleStationPerk: (stationId: string, perk: StationPerk) => Promise<void>;
  onSuggestStation?: (stationId: string) => void;
  onOpenDriverProfile?: (handle: string) => void;
}

function compactDiscountLabels(labels: string[], lang: Language): string {
  const unit = lang === 'fi' ? ' snt' : 'c';
  return labels
    .map((raw) => {
      let s = raw
        .replace(/\s*(?:c|snt)\/L/gi, unit)
        .replace(/\s*c\/kWh/gi, lang === 'fi' ? ' snt/kWh' : ' c/kWh')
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
  evChargeMode = 'DC',
  onSelectEvChargeMode,
  lang,
  t,
  onClose,
  onToggleFavorite,
  onShareDeal,
  onQuickLogFillUp,
  onSelectFuelType,
  onOpenReport,
  onToggleStationPerk,
  onSuggestStation,
  onOpenDriverProfile,
}) => {
  const { station, antiTroll, loyalty, priceEntry } = item;
  const hasPrice = item.hasPrice && Boolean(priceEntry);
  /** On a phone the two things a driver does here stand in the footer, in reach of the thumb. */
  const onPhone = useLayout() !== 'wide';
  const [editingPerks, setEditingPerks] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showAllGradesInEv, setShowAllGradesInEv] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stationPhoto, setStationPhoto] = useState<StationPhotoRecord | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const currentStationIdRef = useRef(station.id);
  currentStationIdRef.current = station.id;

  useEffect(() => {
    let cancelled = false;
    setStationPhoto(null);
    setPhotoNotice(null);
    setShowAllGradesInEv(false);
    void fetchStationPhoto(station.id).then((rec) => {
      if (!cancelled) setStationPhoto(rec);
    });
    return () => {
      cancelled = true;
    };
  }, [station.id]);

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const targetId = station.id;
    setPhotoBusy(true);
    setPhotoNotice(null);
    const res = await uploadStationPhoto(targetId, file);
    if (currentStationIdRef.current !== targetId) return;
    setPhotoBusy(false);
    if (res.ok) {
      setStationPhoto(res.photo);
      setPhotoNotice(lang === 'fi' ? 'Asemakuva tallennettu!' : 'Station photo saved!');
    } else {
      setPhotoNotice(
        lang === 'fi'
          ? 'Kuvan tallennus epäonnistui. Vahvista sähköposti ja yritä uudelleen.'
          : 'Could not upload photo. Verify your email and try again.'
      );
    }
  };

  const handleRemovePhoto = async () => {
    const targetId = station.id;
    setPhotoBusy(true);
    const ok = await removeStationPhoto(targetId);
    if (currentStationIdRef.current !== targetId) return;
    setPhotoBusy(false);
    if (ok) {
      setStationPhoto(null);
      setPhotoNotice(lang === 'fi' ? 'Asemakuva poistettu.' : 'Station photo removed.');
    }
  };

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
  const isDisputed = hasPrice && !isTroll && priceEntry?.status === 'disputed';
  const isCaution = hasPrice && antiTroll.status === 'caution';
  const apple = isAppleDevice();
  const driveMins = estimateOneWayMinutes(routeMode ? item.detourDistanceKm / 2 : item.distanceKm);

  const wazeUrl = getWazeNavigationUrl(station.lat, station.lng);
  const navLinkProps = getNavLinkProps();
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
  const medianCentUnit =
    item.fuelType === 'EV' ? (lang === 'fi' ? 'snt/kWh' : 'c/kWh') : lang === 'fi' ? 'snt/L' : 'c/L';
  const comparison =
    antiTroll.medianOf === 'local'
      ? t.vsNearbyMedian(signedMedianCents, medianCentUnit)
      : antiTroll.medianOf === 'national'
      ? t.vsNationalMedian(signedMedianCents, medianCentUnit)
      : null;
  const priceOrigin = isOwnPrice
    ? lang === 'fi'
      ? 'Oma ilmoituksesi'
      : 'Your report'
    : station.isEvFeed && priceEntry?.source === 'station_feed'
    ? 'Fintraffic Digitraffic (CC BY 4.0)'
    : priceEntry?.source === 'station_feed'
    ? lang === 'fi'
      ? 'Aiempi hinta palautettu'
      : 'Earlier price restored'
    : priceEntry?.reporterHandle
    ? lang === 'fi'
      ? `Ilmoitti @${priceEntry.reporterHandle}`
      : `Reported by @${priceEntry.reporterHandle}`
    : priceEntry?.isGuest
    ? lang === 'fi'
      ? 'Ilmoitti vieras'
      : 'Reported by guest'
    : null;

  const deltaEur = item.netSavingsVsLocalMedianEur;
  const savesClearly = deltaEur > 0.05;
  const costsMoreClearly = deltaEur < -0.05;

  return (
    <aside
      aria-label={`${station.name} · ${t.details}`}
      className="flex flex-col h-full w-full min-w-0 bg-[var(--bg-surface)] text-[var(--text-primary)] overflow-hidden"
    >
      {/* Top Pinned Header */}
      <div className="shrink-0 flex items-start justify-between gap-2.5 pl-4 pr-2 pb-2.5 wide:px-4 wide:py-3.5 pt-2 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)]">
        <div className="min-w-0 flex items-start gap-2.5 flex-1">
          <div className="mt-0.5 shrink-0 sideways:hidden">
            <ChainBadge brand={station.brand} stationName={station.name} size="md" />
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
            aria-label={lang === 'fi' ? 'Jaa hinta' : 'Share price'}
            title={lang === 'fi' ? 'Jaa aseman hintalinkki' : 'Share station price link'}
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
      <div className="flex-1 min-h-0 min-w-0 w-full overflow-y-auto overflow-x-hidden divide-y divide-[var(--border-subtle)]">
        {/* 1. Hero Price + Smart Platform-Adaptive Navigation (always first!) */}
        <section className="px-4 py-3 wide:py-4 space-y-3 min-w-0">
          {hasPrice && priceEntry ? (
            <div className="space-y-2">
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-[var(--text-muted)]">
                    {item.fuelType === 'EV'
                      ? t.yourPriceLabel(`${fuelShortLabel(item.fuelType, lang)} · ${evChargeMode}`)
                      : t.yourPriceLabel(fuelShortLabel(item.fuelType, lang))}
                  </div>
                  <div className="flex items-baseline gap-1 mt-0.5 whitespace-nowrap">
                    <span
                      className={`font-telemetry text-[34px] font-extrabold leading-none ${
                        isTroll
                          ? 'text-[var(--signal-danger)] line-through'
                          : isDisputed
                          ? 'text-[var(--text-muted)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {formatPriceNum(item.effectivePrice, lang)}
                    </span>
                    <span className="text-sm font-semibold text-[var(--text-muted)]">
                      {fuelPriceUnit(item.fuelType)}
                    </span>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-xs text-[var(--text-muted)]">
                    {station.isEvFeed && item.fuelType === 'EV'
                      ? (() => {
                          const pts =
                            evChargeMode === 'AC'
                              ? station.evAcConnectors ?? station.evConnectors ?? 1
                              : station.evConnectors ?? 1;
                          return lang === 'fi' ? `Teho · ${pts} pist.` : `Power · ${pts} pts`;
                        })()
                      : item.fuelType === 'EV'
                      ? lang === 'fi'
                        ? 'Lataushinta'
                        : 'Charging price'
                      : t.pumpSignLabel}
                  </div>
                  <div className="font-telemetry text-[15px] font-semibold text-[var(--text-secondary)] whitespace-nowrap mt-0.5">
                    {station.isEvFeed && item.fuelType === 'EV'
                      ? evChargeMode === 'AC'
                        ? station.evAcMaxKw
                          ? `AC ${station.evAcMaxKw} kW`
                          : 'AC'
                        : station.evMaxKw
                        ? `DC ${station.evMaxKw} kW`
                        : 'DC'
                      : `${formatPriceNum(item.pumpPrice, lang)} ${fuelPriceUnit(item.fuelType)}`}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(() => {
                  const freshness = getPriceFreshness(
                    priceEntry.checkedAt ?? priceEntry.updatedAt,
                    lang
                  );
                  const isLiveFeed = Boolean(station.isEvFeed && priceEntry.source === 'station_feed');
                  const showStale = !isLiveFeed && freshness.tier === 'stale';
                  const reporterHandle = !isLiveFeed ? priceEntry.reporterHandle : null;
                  const isGuestReport = !isLiveFeed && !reporterHandle && Boolean(priceEntry.isGuest);
                  return (
                    <>
                      <span
                        className={`inline-flex items-center gap-1 text-[12px] leading-snug ${
                          showStale
                            ? 'px-2 py-0.5 rounded-lg bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-[var(--signal-warn)] font-semibold'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isLiveFeed
                            ? `Fintraffic Live · ${freshness.relative}`
                            : `${freshness.updatedLabel}${freshness.staleNote ? ` · ${freshness.staleNote}` : ''}`}
                        </span>
                      </span>

                      {reporterHandle &&
                        (onOpenDriverProfile ? (
                          <button
                            type="button"
                            onClick={() => onOpenDriverProfile(reporterHandle)}
                            className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-text)] hover:border-[var(--accent-primary)]/40 transition-colors cursor-pointer max-w-[160px] truncate"
                            title={lang === 'fi' ? `Ilmoitti @${reporterHandle}` : `Reported by @${reporterHandle}`}
                          >
                            @{reporterHandle}
                          </button>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] font-semibold text-[var(--text-secondary)] max-w-[160px] truncate">
                            @{reporterHandle}
                          </span>
                        ))}

                      {isGuestReport && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-muted)]">
                          {lang === 'fi' ? 'Vieras' : 'Guest'}
                        </span>
                      )}
                    </>
                  );
                })()}

                {loyalty.labels.length > 0 && (
                  <span className="inline-flex items-center max-w-full px-2 py-0.5 rounded-lg bg-[var(--signal-best-bg)] text-[12px] font-semibold text-[var(--signal-best)] truncate">
                    <span className="truncate">{compactDiscountLabels(loyalty.labels, lang)}</span>
                  </span>
                )}

                {item.fuelType === 'EV' && item.evStartFeeEur && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-[12px] font-semibold text-[var(--signal-warn)]">
                    {lang === 'fi'
                      ? `Aloitusmaksu ${formatEur(item.evStartFeeEur, lang)}`
                      : `Start fee ${formatEur(item.evStartFeeEur, lang)}`}
                  </span>
                )}

                {item.fuelType === 'EV' && item.evTimeFeeEurMin && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] font-semibold text-[var(--text-secondary)]">
                    {item.evTimeFreeMin
                      ? lang === 'fi'
                        ? `Aikamaksu ${formatDecimal(item.evTimeFeeEurMin, 2, lang)} €/min (${item.evTimeFreeMin} min jälk.)`
                        : `Overtime €${formatDecimal(item.evTimeFeeEurMin, 2, lang)}/min (after ${item.evTimeFreeMin}m)`
                      : lang === 'fi'
                      ? `Aikamaksu ${formatDecimal(item.evTimeFeeEurMin, 2, lang)} €/min`
                      : `Time fee €${formatDecimal(item.evTimeFeeEurMin, 2, lang)}/min`}
                  </span>
                )}
              </div>

              {isTroll && (
                <div className="px-3 py-2 rounded-xl bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-xs space-y-0.5">
                  <div className="flex items-center gap-1.5 text-[var(--signal-danger)] font-bold">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.trollQuarantinedTitle}</span>
                  </div>
                  <p className="text-[var(--text-secondary)] leading-snug">{t.trollQuarantinedHint}</p>
                </div>
              )}

              {isDisputed && (
                <div className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs space-y-0.5">
                  <div className="font-bold text-[var(--text-secondary)]">
                    {item.fuelType === 'EV'
                      ? lang === 'fi'
                        ? 'Tarkista laturilta'
                        : 'Check at charger'
                      : lang === 'fi'
                      ? 'Tarkista taulusta'
                      : 'Check the sign'}
                  </div>
                  <p className="text-[var(--text-muted)] leading-snug">
                    {item.fuelType === 'EV'
                      ? lang === 'fi'
                        ? 'Useampi kuski epäilee tätä hintaa. Hinta on voinut muuttua.'
                        : 'Drivers flagged this price as doubtful. The tariff may have changed.'
                      : lang === 'fi'
                      ? 'Useampi kuski epäilee tätä hintaa. Hinta voi olla muuttunut.'
                      : 'Drivers flagged this price as doubtful. The sign may have changed.'}
                  </p>
                </div>
              )}

              {item.isDetourTrap && item.detourTrapReason && !isTroll && (
                <div className="px-3 py-2 rounded-xl bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-xs space-y-0.5">
                  <div className="flex items-center gap-1.5 text-[var(--signal-warn)] font-bold">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.detourTrapTitle}</span>
                  </div>
                  <p className="text-[var(--text-secondary)] leading-snug">{item.detourTrapReason}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2.5">
              <div>
                <div className="text-sm font-bold text-[var(--text-primary)]">
                  {item.fuelType === 'EV'
                    ? lang === 'fi'
                      ? `${evChargeMode}-lataushintaa ei ole vielä ilmoitettu`
                      : `No ${evChargeMode} charging price reported yet`
                    : lang === 'fi'
                    ? `${fuelShortLabel(item.fuelType, lang)}-hintaa ei ole vielä ilmoitettu`
                    : `No ${fuelShortLabel(item.fuelType, lang)} price reported yet`}
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {station.isEvFeed
                    ? lang === 'fi'
                      ? `${station.evOperator || 'Operaattori'} ei vielä julkaise hintaa Fintraffic-rajapinnassa. Tarkista hinta operaattorin sovelluksesta tai ilmoita se muille kuskeille.`
                      : `${station.evOperator || 'This operator'} doesn't publish live pricing in Fintraffic yet. Check their app — or report the €/kWh price for other drivers.`
                    : item.fuelType === 'EV'
                    ? lang === 'fi'
                      ? 'Lataatko täällä? Ilmoita lataushinta (€/kWh) ja auta muita sähköautoilijoita.'
                      : 'Charging here? Report the €/kWh price to help other EV drivers.'
                    : lang === 'fi'
                    ? 'Ajatko tästä ohi? Ilmoita ensimmäinen tolppahinta ja ansaitse pisteitä.'
                    : 'Passing by? Report the first pump sign price to earn points.'}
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
                {...navLinkProps}
                className={wazePrimary ? primaryBtnCls : secondaryBtnCls}
              >
                <WazeIcon className="w-4 h-4 shrink-0" />
                <span>Waze</span>
              </a>

              <a
                href={nativeMapUrl}
                {...navLinkProps}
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
              <span>
                {item.fuelType === 'EV'
                  ? lang === 'fi'
                    ? 'Latasin tästä'
                    : 'I charged here'
                  : lang === 'fi'
                  ? 'Tankkasin tästä'
                  : 'I filled up here'}
              </span>
            </button>
          )}
        </section>

        {/* 2. All Fuel Grades (in EV mode, keep petrol/diesel hidden behind a 1-tap toggle) */}
        {(() => {
          const isEvMode = item.fuelType === 'EV';
          const cngOnly = isCngOnlyStation(station);
          const displayedGrades: FuelType[] = cngOnly
            ? ['CNG']
            : isEvMode && !showAllGradesInEv
            ? ['EV']
            : [
                ...(isEvMode ? (['EV'] as FuelType[]) : []),
                ...PRIMARY_FUELS,
                ...EXTRA_FUELS.filter(
                  (f) =>
                    !(isEvMode && f === 'EV') &&
                    (f === item.fuelType ||
                      Boolean(station.prices[f]) ||
                      (f === 'HVO' && Boolean(station.supportsHvo)) ||
                      (f === 'CNG' && Boolean(station.supportsCng)) ||
                      (f === 'LPO' && Boolean(station.supportsLpo)) ||
                      (f === 'EV' && station.perks.includes('ev_fast')))
                ),
              ];

          return (
            <section className="px-4 py-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[var(--text-primary)]">
                  {isEvMode && !showAllGradesInEv
                    ? lang === 'fi'
                      ? 'Lataushinta'
                      : 'Charging price'
                    : t.allPumpGradesTitle}
                </h3>
                {isEvMode && !cngOnly && !station.isEvFeed ? (
                  <button
                    type="button"
                    onClick={() => setShowAllGradesInEv((v) => !v)}
                    className="text-[12px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    {showAllGradesInEv
                      ? lang === 'fi'
                        ? 'Piilota bensa/diesel'
                        : 'Hide petrol/diesel'
                      : lang === 'fi'
                      ? 'Näytä myös bensa/diesel'
                      : 'Show petrol/diesel'}
                  </button>
                ) : station.isEvFeed ? (
                  <span className="text-[12px] text-[var(--text-muted)] truncate">
                    {station.evOperator || 'Fintraffic'}
                    {isEvMode &&
                    !showAllGradesInEv &&
                    (station.evMaxKw || station.evDcPriceEur) &&
                    (station.evAcMaxKw || station.evAcPriceEur)
                      ? ` · ${lang === 'fi' ? 'Vaihda napauttamalla' : 'Tap to switch'}`
                      : ''}
                  </span>
                ) : (
                  <span className="text-[12px] text-[var(--text-muted)]">{t.tapToSwitchFuel}</span>
                )}
              </div>

              {isEvMode && !showAllGradesInEv && station.isEvFeed ? (
                (() => {
                  const hasDc = Boolean(station.evMaxKw || station.evDcPriceEur);
                  const hasAc = Boolean(station.evAcMaxKw || station.evAcPriceEur);
                  const dcPrice =
                    station.evDcPriceEur ?? (evChargeMode === 'DC' ? station.prices.EV?.price : undefined);
                  const acPrice =
                    station.evAcPriceEur ?? (evChargeMode === 'AC' ? station.prices.EV?.price : undefined);
                  return (
                    <div className={`grid gap-1.5 ${hasDc && hasAc ? 'grid-cols-2' : 'grid-cols-1'}`}>
                      {hasDc && (
                        <button
                          type="button"
                          onClick={() => onSelectEvChargeMode?.('DC')}
                          aria-pressed={evChargeMode === 'DC'}
                          className={`flex items-center justify-between gap-1.5 min-w-0 px-3 h-10 rounded-lg text-xs border transition-colors cursor-pointer ${
                            evChargeMode === 'DC'
                              ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)] font-bold'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <span className="font-semibold truncate">
                            {station.evMaxKw ? `DC ${station.evMaxKw} kW` : 'DC'}
                          </span>
                          <span className="font-telemetry font-bold shrink-0 whitespace-nowrap">
                            {dcPrice !== undefined ? `${formatPriceNum(dcPrice, lang)} €/kWh` : '—'}
                          </span>
                        </button>
                      )}
                      {hasAc && (
                        <button
                          type="button"
                          onClick={() => onSelectEvChargeMode?.('AC')}
                          aria-pressed={evChargeMode === 'AC'}
                          className={`flex items-center justify-between gap-1.5 min-w-0 px-3 h-10 rounded-lg text-xs border transition-colors cursor-pointer ${
                            evChargeMode === 'AC'
                              ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)] font-bold'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <span className="font-semibold truncate">
                            {station.evAcMaxKw
                              ? `AC ${station.evAcMaxKw} kW`
                              : lang === 'fi'
                              ? 'AC-lataus'
                              : 'AC charge'}
                          </span>
                          <span className="font-telemetry font-bold shrink-0 whitespace-nowrap">
                            {acPrice !== undefined ? `${formatPriceNum(acPrice, lang)} €/kWh` : '—'}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div
                  className={`grid gap-1.5 ${
                    displayedGrades.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                  }`}
                >
                  {displayedGrades.map((f) => {
                    const entry = station.prices[f];
                    const isActive = f === item.fuelType;
                    return (
                      <button
                        key={f}
                        type="button"
                        disabled={!entry}
                        onClick={() => entry && onSelectFuelType(f)}
                        aria-pressed={isActive}
                        className={`flex items-center justify-between gap-1.5 min-w-0 px-3 h-10 rounded-lg text-xs border transition-colors ${
                          isActive
                            ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)] font-bold cursor-pointer'
                            : entry
                            ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer'
                            : 'bg-[var(--bg-elevated)]/40 border-[var(--border-subtle)]/60 text-[var(--text-muted)] opacity-55 cursor-not-allowed'
                        }`}
                      >
                        <span className="font-semibold truncate">
                          {fuelShortLabel(f, lang)}
                        </span>
                        <span className="font-telemetry font-bold shrink-0 whitespace-nowrap">
                          {entry ? `${formatPriceNum(entry.price, lang)} ${f === 'EV' ? '€/kWh' : '€'}` : '—'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })()}

        {/* 3. Compact Total Cost Breakdown (single clear verdict, never conflicting with detour trap) */}
        {hasPrice && (
          <section className="px-4 py-3.5 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--text-primary)]">
                {item.fuelType === 'EV'
                  ? lang === 'fi'
                    ? 'Latauksen todellinen hinta'
                    : 'What this charge costs'
                  : t.costSectionTitle}
              </h3>
              <span className="text-[12px] text-[var(--text-muted)] truncate">
                {carTitle(car, lang)}
              </span>
            </div>

            <dl className="space-y-0.5 text-xs">
              <div className="flex justify-between gap-2 py-0.5">
                <dt className="text-[var(--text-secondary)] min-w-0">
                  {item.fuelType === 'EV'
                    ? lang === 'fi'
                      ? `Lataus (${car.typicalFillLiters} kWh × ${formatPriceNum(item.effectivePrice, lang)} €${
                          item.evChargeMinutes ? ` · ~${item.evChargeMinutes} min` : ''
                        })`
                      : `Charging (${car.typicalFillLiters} kWh × ${formatPriceNum(item.effectivePrice, lang)} €${
                          item.evChargeMinutes ? ` · ~${item.evChargeMinutes} min` : ''
                        })`
                    : t.fuelCostRow(car.typicalFillLiters, formatPriceNum(item.effectivePrice, lang))}
                </dt>
                <dd className="font-telemetry font-semibold shrink-0 whitespace-nowrap">
                  {formatEur(
                    item.fuelType === 'EV' && item.evExtraFeesEur
                      ? Number((item.effectivePrice * car.typicalFillLiters).toFixed(2))
                      : item.fillCostEur,
                    lang
                  )}
                </dd>
              </div>
              {item.fuelType === 'EV' && item.evStartFeeEur && (
                <div className="flex justify-between gap-2 py-0.5">
                  <dt className="text-[var(--text-secondary)] min-w-0">
                    {lang === 'fi' ? 'Aloitusmaksu' : 'Start fee'}
                  </dt>
                  <dd className="font-telemetry font-semibold text-[var(--signal-warn)] shrink-0 whitespace-nowrap">
                    +{formatEur(item.evStartFeeEur, lang)}
                  </dd>
                </div>
              )}
              {item.fuelType === 'EV' && item.evTimeFeeCostEur && item.evTimeFeeEurMin ? (
                <div className="flex justify-between gap-2 py-0.5">
                  <dt className="text-[var(--text-secondary)] min-w-0">
                    {item.evTimeFreeMin
                      ? lang === 'fi'
                        ? `Aikamaksu (${formatDecimal(item.evTimeFeeEurMin, 2, lang)} €/min, ${item.evTimeFreeMin} min jälk.)`
                        : `Time fee (€${formatDecimal(item.evTimeFeeEurMin, 2, lang)}/min after ${item.evTimeFreeMin}m)`
                      : lang === 'fi'
                      ? `Aikamaksu (~${item.evChargeMinutes ?? 0} min × ${formatDecimal(item.evTimeFeeEurMin, 2, lang)} €/min)`
                      : `Time fee (~${item.evChargeMinutes ?? 0}m × €${formatDecimal(item.evTimeFeeEurMin, 2, lang)}/min)`}
                  </dt>
                  <dd className="font-telemetry font-semibold text-[var(--signal-warn)] shrink-0 whitespace-nowrap">
                    +{formatEur(item.evTimeFeeCostEur, lang)}
                  </dd>
                </div>
              ) : null}
              {item.fuelType === 'EV' && item.evTimeFeeEurMin && !item.evTimeFeeCostEur && item.evTimeFreeMin ? (
                <div className="flex justify-between gap-2 py-0.5 text-[12px] text-[var(--text-muted)]">
                  <dt className="min-w-0">
                    {lang === 'fi'
                      ? `Aikamaksu vasta ${item.evTimeFreeMin} min jälkeen (${formatDecimal(item.evTimeFeeEurMin, 2, lang)} €/min)`
                      : `Overtime fee only after ${item.evTimeFreeMin} min (€${formatDecimal(item.evTimeFeeEurMin, 2, lang)}/min)`}
                  </dt>
                  <dd className="font-telemetry shrink-0 whitespace-nowrap">
                    {formatEur(0, lang)}
                  </dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-2 py-0.5">
                <dt className="text-[var(--text-secondary)] min-w-0">
                  {item.fuelType === 'EV'
                    ? routeMode
                      ? lang === 'fi'
                        ? `Kiertotie (${formatKm(item.detourDistanceKm, lang)} · ${formatDecimal(getEffectiveConsumption(car), 1, lang)} kWh/100 km)`
                        : `Detour (${formatKm(item.detourDistanceKm, lang)} @ ${formatDecimal(getEffectiveConsumption(car), 1, lang)} kWh/100)`
                      : lang === 'fi'
                      ? `Edestakaisin (${formatKm(item.detourDistanceKm, lang)} · ${formatDecimal(getEffectiveConsumption(car), 1, lang)} kWh/100 km)`
                      : `Round trip (${formatKm(item.detourDistanceKm, lang)} @ ${formatDecimal(getEffectiveConsumption(car), 1, lang)} kWh/100)`
                    : routeMode
                    ? t.detourFuelRow(
                        formatKm(item.detourDistanceKm, lang),
                        formatDecimal(getEffectiveConsumption(car), 1, lang)
                      )
                    : t.roundTripRow(
                        formatKm(item.detourDistanceKm, lang),
                        formatDecimal(getEffectiveConsumption(car), 1, lang)
                      )}
                </dt>
                <dd className="font-telemetry font-semibold text-[var(--signal-warn)] shrink-0 whitespace-nowrap">
                  +{formatEur(item.detourFuelCostEur, lang)}
                </dd>
              </div>
              {item.detourTimeCostEur > 0 && (
                <div className="flex justify-between gap-2 py-0.5">
                  <dt className="text-[var(--text-secondary)] min-w-0">
                    {t.driveTimeRow(item.detourMinutes, formatEur(car.hourlyTimeValueEur, lang))}
                  </dt>
                  <dd className="font-telemetry font-semibold text-[var(--text-secondary)] shrink-0 whitespace-nowrap">
                    +{formatEur(item.detourTimeCostEur, lang)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-2 pt-2 mt-1 border-t border-[var(--border-subtle)] text-sm font-bold">
                <dt className="min-w-0">{t.trueTotalRow}</dt>
                <dd className="font-telemetry shrink-0 whitespace-nowrap">
                  {formatEur(item.trueTotalCostEur, lang)}
                </dd>
              </div>
            </dl>

            {!isTroll && !item.isDetourTrap && antiTroll.medianOf === 'local' && (
              <div
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  savesClearly
                    ? 'bg-[var(--signal-best-bg)] text-[var(--signal-best)]'
                    : costsMoreClearly
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                }`}
              >
                {savesClearly
                  ? item.fuelType === 'EV' && lang === 'en'
                    ? `Saves ${formatEur(deltaEur, lang)} vs charging nearby`
                    : t.verdictSaves(formatEur(deltaEur, lang))
                  : costsMoreClearly
                  ? item.fuelType === 'EV' && lang === 'en'
                    ? `Costs ${formatEur(Math.abs(deltaEur), lang)} more than charging nearby`
                    : t.verdictCostsMore(formatEur(Math.abs(deltaEur), lang))
                  : t.verdictAverage}
              </div>
            )}
          </section>
        )}

        {/* 4. Station Perks & Services */}
        <section className="px-4 py-3.5 space-y-2">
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
        </section>

        {/* 5. Collapsible Trust & Station Crown Details (calm 1-line summary by default) */}
        {(hasPrice || mayor) && (
          <section className="px-4 py-1.5">
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              aria-expanded={showDetails}
              className="w-full flex items-center justify-between gap-2 min-h-[44px] text-left cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                {hasPrice && priceEntry ? (
                  <>
                    {isTroll ? (
                      <ShieldAlert className="w-4 h-4 text-[var(--signal-danger)] shrink-0" />
                    ) : isCaution ? (
                      <AlertTriangle className="w-4 h-4 text-[var(--signal-warn)] shrink-0" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-[var(--signal-best)] shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-[var(--text-secondary)] truncate">
                      {isTroll
                        ? t.trollQuarantinedTitle
                        : isCaution
                        ? t.cautionPriceTitle
                        : t.verifiedPriceTitle}
                      {' · '}
                      <span className="font-telemetry">{antiTroll.score}/100</span>
                    </span>
                  </>
                ) : (
                  <span className="text-xs font-semibold text-[var(--text-secondary)] truncate">
                    {lang === 'fi' ? 'Aseman kruunu ja tiedot' : 'Station crown & details'}
                  </span>
                )}
                {mayor?.isUserMayor && (
                  <Crown size={13} weight="fill" className="text-[var(--signal-gold)] shrink-0" />
                )}
              </div>

              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--text-muted)] shrink-0">
                <span>
                  {showDetails
                    ? lang === 'fi'
                      ? 'Piilota'
                      : 'Hide'
                    : lang === 'fi'
                    ? 'Lisätiedot'
                    : 'Details'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${showDetails ? 'rotate-180' : ''}`}
                />
              </span>
            </button>

            {showDetails && (
              <div className="pt-3 space-y-3">
                {hasPrice && priceEntry && (
                  <div className="space-y-2 text-[12px]">
                    <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                      <span className="truncate">
                        {comparison && (
                          <span className="font-telemetry font-semibold text-[var(--text-primary)]">
                            {comparison}
                          </span>
                        )}
                        {comparison && priceOrigin && ' · '}
                        {priceOrigin}
                      </span>
                      <div className="flex items-center gap-1.5 text-[var(--text-muted)] shrink-0">
                        {priceEntry.photoVerified && (
                          <span className="inline-flex items-center gap-1 text-[var(--signal-best)] font-semibold">
                            <Camera className="w-3 h-3" />
                            <span>{t.photoOcrBadge}</span>
                          </span>
                        )}
                        <span>
                          {formatRelativeTime(priceEntry.checkedAt ?? priceEntry.updatedAt, lang)}
                        </span>
                      </div>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${antiTroll.score}%`,
                          backgroundColor: isTroll
                            ? 'var(--signal-danger)'
                            : isCaution
                            ? 'var(--signal-warn)'
                            : 'var(--signal-best)',
                        }}
                      />
                    </div>

                    {antiTroll.reasons.map((reason) => (
                      <p key={reason} className="text-[var(--text-muted)] leading-snug">
                        • {reason}
                      </p>
                    ))}

                    {isOwnPrice && (
                      <p className="text-[var(--text-muted)] leading-snug">
                        {lang === 'fi'
                          ? 'Tämä on oma ilmoituksesi. Muut kuljettajat voivat vahvistaa sen.'
                          : 'This is your own report. Other drivers can confirm it.'}
                      </p>
                    )}
                  </div>
                )}

                {mayor && (
                  <div className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                    <div className="flex items-center gap-2 min-w-0">
                      <RankCrest tier={mayor.mayorTier.id} size={22} />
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

                    {!mayor.isUserMayor && !(station.isEvFeed && priceEntry?.source === 'station_feed') && (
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
              </div>
            )}
          </section>
        )}

        {/* 5b. Community Station Photo */}
        {(stationPhoto || isSignedIn) && (
          <section className="px-4 py-3 space-y-2 border-b border-[var(--border-subtle)]">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleUploadPhoto(e)}
              className="hidden"
            />
            {stationPhoto ? (
              <div className="space-y-1.5">
                <div className="relative rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-elevated)] aspect-[16/9]">
                  <img
                    src={stationPhoto.photoUrl}
                    alt={`${station.name}`}
                    width={900}
                    height={506}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  <span className="truncate">
                    {lang === 'fi'
                      ? `Kuva: ${stationPhoto.uploadedByHandle}`
                      : `Photo by ${stationPhoto.uploadedByHandle}`}
                  </span>
                  {isSignedIn && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={photoBusy}
                        onClick={() => photoInputRef.current?.click()}
                        className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{lang === 'fi' ? 'Päivitä' : 'Update'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={photoBusy}
                        onClick={() => void handleRemovePhoto()}
                        aria-label={lang === 'fi' ? 'Poista asemakuva' : 'Remove station photo'}
                        className="inline-flex items-center justify-center w-11 h-11 rounded-lg text-[var(--text-muted)] hover:text-[var(--signal-danger)] hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              isSignedIn && (
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => photoInputRef.current?.click()}
                  className="w-full min-h-[44px] px-3 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors disabled:opacity-50"
                >
                  {photoBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  )}
                  <span>
                    {photoBusy
                      ? lang === 'fi'
                        ? 'Tallennetaan kuvaa…'
                        : 'Uploading photo…'
                      : lang === 'fi'
                      ? 'Lisää kuva asemasta'
                      : 'Add station photo'}
                  </span>
                </button>
              )
            )}
            {photoNotice && (
              <p role="status" className="text-xs font-medium text-[var(--accent-text)]">
                {photoNotice}
              </p>
            )}
          </section>
        )}

        {/* 6. Collapsible 14-day price history + Suggest a station correction */}
        <section className="px-4 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              aria-expanded={historyOpen}
              className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <span>{lang === 'fi' ? '30 pv hintahistoria' : '30-day price history'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${historyOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {onSuggestStation && (
              <button
                type="button"
                onClick={() => onSuggestStation(station.id)}
                className="inline-flex items-center min-h-[44px] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                {lang === 'fi' ? 'Ehdota korjausta' : 'Suggest correction'}
              </button>
            )}
          </div>
          {historyOpen && (
            <LazyTab
              page={PAGES.history}
              lang={lang}
              props={{ stationId: station.id, fuelType: item.fuelType, lang }}
            />
          )}
        </section>
      </div>

      {/* Pinned Bottom Action Footer */}
      {(() => {
        const isLiveEvFeed = Boolean(station.isEvFeed && priceEntry?.source === 'station_feed');
        return (
      <div className="shrink-0 px-4 py-3 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] flex items-center gap-2">
        {onPhone && (
          <>
            {!isLiveEvFeed && (
              <button type="button" onClick={() => onOpenReport(station.id)} className={`flex-1 h-12 ${secondaryBtnCls}`}>
                <PencilLine className="w-4 h-4 shrink-0" />
                <span>{lang === 'fi' ? 'Tarkista hinnat' : 'Check prices'}</span>
              </button>
            )}
            <a
              href={wazePrimary ? wazeUrl : nativeMapUrl}
              {...navLinkProps}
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
            title={`${
              item.fuelType === 'EV'
                ? lang === 'fi'
                  ? 'Kirjaa lataus Autotalliin'
                  : 'Log this charge in Garage'
                : lang === 'fi'
                ? 'Kirjaa tankkaus Autotalliin'
                : 'Log this fill-up in Garage'
            }${
              isSignedIn
                ? lang === 'fi'
                  ? ' (+5, kerran päivässä)'
                  : ' (+5, once a day)'
                : ''
            }`}
            className={`${isLiveEvFeed ? 'flex-1' : 'shrink-0'} inline-flex items-center justify-center gap-1.5 h-11 px-3 rounded-xl text-xs font-bold bg-[var(--signal-best-bg)] hover:brightness-110 text-[var(--signal-best)] border border-[var(--signal-best)]/30 transition cursor-pointer whitespace-nowrap disabled:opacity-50`}
          >
            <GasPump size={15} weight="duotone" />
            <span>
              {item.fuelType === 'EV'
                ? lang === 'fi'
                  ? 'Kirjaa lataus'
                  : 'Log charge'
                : lang === 'fi'
                ? 'Tankkasin'
                : 'Log fill-up'}
            </span>
          </button>
        )}

        {!onPhone && !isLiveEvFeed && (
        <button
          type="button"
          onClick={() => onOpenReport(station.id)}
          className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-3.5 rounded-xl text-xs font-bold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] transition-colors cursor-pointer truncate"
        >
          <PencilLine className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {item.fuelType === 'EV'
              ? lang === 'fi'
                ? 'Päivitä lataushinta'
                : 'Update charging price'
              : t.updatePriceCta}
          </span>
        </button>
        )}
      </div>
        );
      })()}
    </aside>
  );
};
