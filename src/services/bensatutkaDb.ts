import type {
  AlertSettings,
  BadgeId,
  CarProfile,
  CycleDayPoint,
  DriverAccount,
  FillUpLog,
  FuelType,
  LoyaltyWallet,
  PriceEntry,
  StationBrand,
  StationPerk,
} from '../types/fuel';
import type {
  DriverStats,
  LeaderboardDriver,
  LiveStationMayorRecord,
} from '../engine/gamification';
import type { ReporterModerationRecord } from '../engine/moderation';
import { supabase } from './supabaseClient';

export interface LiveStationPriceRow {
  station_id: string;
  fuel_type: FuelType;
  price: number;
  previous_price: number;
  reporter_id: string | null;
  reporter_handle: string;
  reporter_trust: number;
  confirmations: number;
  flags: number;
  photo_verified: boolean;
  gps_verified: boolean;
  source: 'community' | 'photo_ocr' | 'station_feed';
  updated_at: string;
}

export interface DbProfileRow {
  id: string;
  handle: string;
  avatar_url: string | null;
  xp: number;
  trust_score: number;
  reports_count: number;
  weekly_updates: number;
  weekly_reset_key: string;
  streak_days: number;
  last_report_date: string | null;
  photo_reports_count: number;
  stale_bounties_count: number;
  trolls_flagged_count: number;
  fillups_logged_count: number;
  visited_station_ids: string[];
  visited_cities: string[];
  weekly_chains: string[];
  daily_date_key: string | null;
  daily_updates: number;
  daily_stale_rescues: number;
  daily_photo_scans: number;
  claimed_quest_ids: string[];
  community_saved_eur: number;
  unlocked_badges: string[];
  strikes: number;
  false_reports: number;
  restricted_until: string | null;
  last_strike_reason: string | null;
  created_at: string;
}

export function rowToPriceEntry(row: LiveStationPriceRow): PriceEntry {
  return {
    price: Number(row.price),
    previousPrice: Number(row.previous_price),
    updatedAt: row.updated_at,
    reporter: row.reporter_handle || 'Community',
    reporterTrust: row.reporter_trust ?? 80,
    confirmations: row.confirmations ?? 0,
    flags: row.flags ?? 0,
    photoVerified: Boolean(row.photo_verified),
    gpsVerified: Boolean(row.gps_verified),
    source: row.source ?? 'community',
  };
}

/**
 * Fetches all live station_prices from Supabase Postgres in parallel 1,000-row pages
 * (~150-300 ms from Stockholm eu-north-1) and returns a stationId -> FuelType -> PriceEntry map.
 */
export async function fetchAllLiveStationPrices(): Promise<{
  pricesByStation: Record<string, Partial<Record<FuelType, PriceEntry>>>;
  totalRows: number;
}> {
  if (!supabase) return { pricesByStation: {}, totalRows: 0 };

  const PAGE = 1000;
  const maxPages = 6; // up to 6,000 rows (we have ~4,857)
  const pagePromises = Array.from({ length: maxPages }, (_, idx) =>
    supabase!
      .from('station_prices')
      .select(
        'station_id,fuel_type,price,previous_price,reporter_id,reporter_handle,reporter_trust,confirmations,flags,photo_verified,gps_verified,source,updated_at'
      )
      .range(idx * PAGE, idx * PAGE + PAGE - 1)
  );

  const results = await Promise.all(pagePromises);
  const pricesByStation: Record<string, Partial<Record<FuelType, PriceEntry>>> = {};
  let totalRows = 0;

  for (const res of results) {
    if (res.error || !res.data) continue;
    for (const row of res.data as unknown as LiveStationPriceRow[]) {
      totalRows += 1;
      if (!pricesByStation[row.station_id]) {
        pricesByStation[row.station_id] = {};
      }
      pricesByStation[row.station_id][row.fuel_type] = rowToPriceEntry(row);
    }
  }

  return { pricesByStation, totalRows };
}

/**
 * Subscribes to live Realtime price updates across Finland via Supabase Postgres Changes.
 */
export function subscribeToLiveStationPrices(
  onUpdate: (stationId: string, fuelType: FuelType, entry: PriceEntry) => void
): () => void {
  if (!supabase) return () => {};

  const channel = supabase
    .channel('bensatutka-live-prices')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'station_prices',
      },
      (payload) => {
        const row = payload.new as LiveStationPriceRow | undefined;
        if (!row || !row.station_id || !row.fuel_type) return;
        onUpdate(row.station_id, row.fuel_type, rowToPriceEntry(row));
      }
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

export async function fetchLiveLeaderboardProfiles(limit = 25): Promise<LeaderboardDriver[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('id,handle,avatar_url,xp,weekly_updates,streak_days,visited_cities')
    .order('weekly_updates', { ascending: false })
    .order('xp', { ascending: false })
    .limit(limit);

  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id as string,
    handle: row.handle as string,
    city: Array.isArray(row.visited_cities) && row.visited_cities[0] ? String(row.visited_cities[0]) : 'Suomi',
    weeklyUpdates: Number(row.weekly_updates ?? 0),
    xp: Number(row.xp ?? 0),
    streakDays: Number(row.streak_days ?? 0),
    avatarDataUrl: (row.avatar_url as string | null) ?? undefined,
  }));
}

/**
 * Computes genuine 14-day daily price aggregates from verified Supabase price_reports.
 * Returns [] when no historical reports exist yet (zero fabricated curves).
 */
export async function fetch14DayPriceHistoryFromSupabase(
  fuelType: FuelType
): Promise<CycleDayPoint[]> {
  if (!supabase) return [];
  const sinceIso = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from('price_reports')
    .select('price,created_at')
    .eq('fuel_type', fuelType)
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: true })
    .limit(2000);

  if (error || !data || data.length === 0) return [];

  const byDay = new Map<string, number[]>();
  for (const row of data as Array<{ price: number; created_at: string }>) {
    const price = Number(row.price);
    if (!Number.isFinite(price) || price <= 0.5 || price >= 4.0) continue;
    const dayKey = String(row.created_at).slice(0, 10);
    const arr = byDay.get(dayKey) ?? [];
    arr.push(price);
    byDay.set(dayKey, arr);
  }

  const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const sortedDays = Array.from(byDay.entries()).sort(([a], [b]) => a.localeCompare(b));
  const points: CycleDayPoint[] = [];

  for (let i = 0; i < sortedDays.length; i++) {
    const [dateIso, prices] = sortedDays[i];
    const d = new Date(`${dateIso}T12:00:00Z`);
    const dow = d.getUTCDay();
    const avg = Number((prices.reduce((s, v) => s + v, 0) / prices.length).toFixed(3));
    const min = Number(Math.min(...prices).toFixed(3));
    const max = Number(Math.max(...prices).toFixed(3));
    const prevAvg = i > 0 ? points[i - 1].avgPrice : avg;
    points.push({
      dayLabel: `${d.getUTCDate()}.${d.getUTCMonth() + 1}.`,
      weekday: weekdayNames[dow],
      dayOfWeek: dow,
      dateIso,
      avgPrice: avg,
      minPrice: min,
      maxPrice: max,
      isHikeDay: i > 0 && avg - prevAvg >= 0.05,
    });
  }

  return points;
}

/**
 * Computes real 30-day King of the Pump / Station Mayors from verified Supabase price_reports.
 */
export async function fetchLiveStationMayorsFromSupabase(): Promise<
  Record<string, LiveStationMayorRecord>
> {
  if (!supabase) return {};
  const sinceIso = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from('price_reports')
    .select('station_id,reporter_id,reporter_handle')
    .gte('created_at', sinceIso)
    .limit(5000);

  if (error || !data || data.length === 0) return {};

  const countsByStation = new Map<string, Map<string, { handle: string; updates: number }>>();
  for (const row of data as Array<{
    station_id: string;
    reporter_id: string | null;
    reporter_handle: string;
  }>) {
    const handle = row.reporter_handle?.trim();
    if (!handle) continue;
    const key = (row.reporter_id || handle).toLowerCase();
    let stMap = countsByStation.get(row.station_id);
    if (!stMap) {
      stMap = new Map();
      countsByStation.set(row.station_id, stMap);
    }
    const existing = stMap.get(key);
    if (existing) {
      existing.updates += 1;
    } else {
      stMap.set(key, { handle, updates: 1 });
    }
  }

  const mayors: Record<string, LiveStationMayorRecord> = {};
  for (const [stationId, stMap] of countsByStation.entries()) {
    let best: { handle: string; updates: number } | null = null;
    for (const entry of stMap.values()) {
      if (!best || entry.updates > best.updates) {
        best = entry;
      }
    }
    if (best) {
      mayors[stationId] = {
        handle: best.handle,
        updates: best.updates,
        xp: best.updates * 40,
      };
    }
  }
  return mayors;
}

export interface SignedInBundle {
  userId: string;
  email: string;
  emailVerified: boolean;
  account: DriverAccount;
  stats: DriverStats;
  moderationRecord?: ReporterModerationRecord;
  garage?: {
    cars: CarProfile[];
    activeCarId?: string | null;
    wallet?: Partial<LoyaltyWallet>;
    alertSettings?: Partial<AlertSettings>;
    favoriteStationIds?: string[];
  };
  fillUpLogs: FillUpLog[];
}

export function profileRowToBundleParts(
  row: DbProfileRow,
  email: string
): {
  account: DriverAccount;
  stats: DriverStats;
  moderationRecord?: ReporterModerationRecord;
} {
  const badges = (row.unlocked_badges ?? []) as BadgeId[];
  const today = new Date().toISOString().slice(0, 10);

  const account: DriverAccount = {
    email,
    handle: row.handle,
    trustScore: row.trust_score,
    reportsCount: row.reports_count,
    signedInAt: row.created_at,
    avatarDataUrl: row.avatar_url ?? undefined,
    xp: row.xp,
    weeklyUpdates: row.weekly_updates,
    streakDays: row.streak_days,
    lastReportDateIso: row.last_report_date ?? undefined,
    photoReportsCount: row.photo_reports_count,
    staleBountiesCount: row.stale_bounties_count,
    trollsFlaggedCount: row.trolls_flagged_count,
    visitedStationIds: row.visited_station_ids ?? [],
    visitedCities: row.visited_cities ?? [],
    communitySavedEur: Number(row.community_saved_eur ?? 0),
    unlockedBadges: badges,
  };

  const stats: DriverStats = {
    xp: row.xp,
    reportsCount: row.reports_count,
    weeklyUpdates: row.weekly_updates,
    streakDays: row.streak_days,
    lastReportDateIso: row.last_report_date ?? undefined,
    photoReportsCount: row.photo_reports_count,
    staleBountiesCount: row.stale_bounties_count,
    trollsFlaggedCount: row.trolls_flagged_count,
    fillUpsLoggedCount: row.fillups_logged_count,
    visitedStationIds: row.visited_station_ids ?? [],
    visitedCities: row.visited_cities ?? [],
    stationUpdateCounts: {},
    weeklyChainsReported: (row.weekly_chains ?? []) as StationBrand[],
    dailyDateKey: row.daily_date_key ?? today,
    dailyUpdates: row.daily_date_key === today ? row.daily_updates : 0,
    dailyStaleRescues: row.daily_date_key === today ? row.daily_stale_rescues : 0,
    dailyPhotoScans: row.daily_date_key === today ? row.daily_photo_scans : 0,
    claimedQuestIds: row.claimed_quest_ids ?? [],
    communitySavedEur: Number(row.community_saved_eur ?? 0),
    unlockedBadges: badges,
  };

  const moderationRecord: ReporterModerationRecord | undefined =
    row.strikes > 0
      ? {
          handle: row.handle,
          strikes: row.strikes,
          falseReports: row.false_reports,
          restrictedUntilIso: row.restricted_until ?? undefined,
          lastReason: row.last_strike_reason ?? undefined,
        }
      : undefined;

  return { account, stats, moderationRecord };
}

export async function fetchCurrentUserBundle(): Promise<SignedInBundle | null> {
  if (!supabase) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return null;

  const user = session.user;
  const [profileRes, garageRes, logsRes, reportsRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase.from('user_garage').select('*').eq('user_id', user.id).maybeSingle(),
    supabase
      .from('fillup_logs')
      .select('*')
      .eq('user_id', user.id)
      .order('logged_at', { ascending: false })
      .limit(60),
    supabase
      .from('price_reports')
      .select('station_id')
      .eq('reporter_id', user.id)
      .gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString()),
  ]);

  if (!profileRes.data) return null;
  const emailVerified = Boolean(user.email_confirmed_at);
  const { account, stats, moderationRecord } = profileRowToBundleParts(
    profileRes.data as DbProfileRow,
    user.email ?? ''
  );
  account.emailVerified = emailVerified;

  // Hydrate real 30-day station counts for King of the Pump turf tracking
  if (reportsRes.data) {
    const counts: Record<string, number> = {};
    for (const r of reportsRes.data as Array<{ station_id: string }>) {
      counts[r.station_id] = (counts[r.station_id] ?? 0) + 1;
    }
    stats.stationUpdateCounts = counts;
    account.stationUpdateCounts = counts;
  }

  const garageRow = garageRes.data as
    | {
        cars?: CarProfile[];
        active_car_id?: string | null;
        loyalty_wallet?: Partial<LoyaltyWallet>;
        alert_settings?: Partial<AlertSettings>;
        favorite_station_ids?: string[];
      }
    | null;

  const fillUpLogs: FillUpLog[] = (logsRes.data ?? []).map((r) => ({
    id: String(r.id),
    carId: String(r.car_id),
    stationId: (r.station_id as string | null) ?? undefined,
    stationName: String(r.station_name),
    fuelType: r.fuel_type as FuelType,
    liters: Number(r.liters),
    pricePerLiter: Number(r.price_per_liter),
    totalEur: Number(r.total_eur),
    savedVsMedianEur: Number(r.saved_vs_median_eur ?? 0),
    odometerKm: typeof r.odometer_km === 'number' ? r.odometer_km : undefined,
    loggedAt: String(r.logged_at),
  }));

  return {
    userId: user.id,
    email: user.email ?? '',
    emailVerified,
    account,
    stats,
    moderationRecord,
    garage: garageRow
      ? {
          cars: Array.isArray(garageRow.cars) ? garageRow.cars : [],
          activeCarId: garageRow.active_car_id,
          wallet: garageRow.loyalty_wallet,
          alertSettings: garageRow.alert_settings,
          favoriteStationIds: garageRow.favorite_station_ids,
        }
      : undefined,
    fillUpLogs,
  };
}

export interface AuthActionResult {
  ok: boolean;
  needsEmailConfirm?: boolean;
  emailNotConfirmed?: boolean;
  alreadyRegistered?: boolean;
  rateLimited?: boolean;
  error?: string;
}

function getAuthRedirectUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

export async function signInOrSignUpWithPassword(params: {
  mode: 'signin' | 'signup';
  email: string;
  password: string;
  handle?: string;
  captchaToken?: string;
}): Promise<AuthActionResult> {
  if (!supabase) return { ok: false, error: 'Authentication service is unavailable.' };

  const cleanEmail = params.email.trim().toLowerCase();
  const cleanCaptcha = params.captchaToken?.trim() || undefined;

  if (params.mode === 'signin') {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: params.password,
      ...(cleanCaptcha ? { options: { captchaToken: cleanCaptcha } } : {}),
    });
    if (error) {
      const msg = error.message || '';
      if (/email not confirmed/i.test(msg)) {
        return { ok: false, emailNotConfirmed: true, error: msg };
      }
      if (/rate limit|too many/i.test(msg)) {
        return { ok: false, rateLimited: true, error: msg };
      }
      return { ok: false, error: msg };
    }
    if (data.user && !data.user.email_confirmed_at) {
      return { ok: true, needsEmailConfirm: true };
    }
    return { ok: true };
  }

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password: params.password,
    options: {
      data: params.handle?.trim() ? { handle: params.handle.trim() } : undefined,
      emailRedirectTo: getAuthRedirectUrl(),
      ...(cleanCaptcha ? { captchaToken: cleanCaptcha } : {}),
    },
  });
  if (error) {
    const msg = error.message || '';
    if (/already registered|already exists/i.test(msg)) {
      return { ok: false, alreadyRegistered: true, error: msg };
    }
    if (/rate limit|too many|over_email_send_rate_limit/i.test(msg)) {
      return { ok: false, rateLimited: true, error: msg };
    }
    return { ok: false, error: msg };
  }
  // Supabase returns identities=[] for an already-confirmed existing email (anti-enumeration)
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { ok: false, alreadyRegistered: true };
  }
  if (!data.session || !data.user?.email_confirmed_at) {
    return { ok: true, needsEmailConfirm: true };
  }
  return { ok: true };
}

export async function resendVerificationEmail(
  email: string,
  captchaToken?: string
): Promise<AuthActionResult> {
  if (!supabase) return { ok: false, error: 'Authentication service is unavailable.' };
  const cleanCaptcha = captchaToken?.trim() || undefined;
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase(),
    options: {
      emailRedirectTo: getAuthRedirectUrl(),
      ...(cleanCaptcha ? { captchaToken: cleanCaptcha } : {}),
    },
  });
  if (error) {
    const msg = error.message || '';
    if (/rate limit|too many|security purposes/i.test(msg)) {
      return { ok: false, rateLimited: true, error: msg };
    }
    return { ok: false, error: msg };
  }
  return { ok: true };
}

export async function sendPasswordResetEmail(
  email: string,
  captchaToken?: string
): Promise<AuthActionResult> {
  if (!supabase) return { ok: false, error: 'Authentication service is unavailable.' };
  const cleanCaptcha = captchaToken?.trim() || undefined;
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: getAuthRedirectUrl(),
    ...(cleanCaptcha ? { captchaToken: cleanCaptcha } : {}),
  });
  if (error) {
    const msg = error.message || '';
    if (/rate limit|too many|security purposes/i.test(msg)) {
      return { ok: false, rateLimited: true, error: msg };
    }
    return { ok: false, error: msg };
  }
  return { ok: true };
}

export async function updateUserPassword(newPassword: string): Promise<AuthActionResult> {
  if (!supabase) return { ok: false, error: 'Authentication service is unavailable.' };
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function refreshSupabaseUserVerification(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getUser();
  return Boolean(data.user?.email_confirmed_at);
}

export async function signOutFromSupabase(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function updateSupabaseHandle(
  userId: string,
  handle: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'offline' };
  const { error } = await supabase
    .from('profiles')
    .update({ handle: handle.trim(), updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function uploadAvatarDataUrlToSupabase(
  userId: string,
  dataUrl: string | undefined
): Promise<string | undefined> {
  if (!supabase) return dataUrl;

  if (!dataUrl) {
    await supabase.storage.from('avatars').remove([`${userId}/avatar.jpg`]);
    await supabase
      .from('profiles')
      .update({ avatar_url: null, updated_at: new Date().toISOString() })
      .eq('id', userId);
    return undefined;
  }

  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const path = `${userId}/avatar.jpg`;

  const { error: uploadErr } = await supabase.storage.from('avatars').upload(path, blob, {
    contentType: 'image/jpeg',
    upsert: true,
    cacheControl: '3600',
  });
  if (uploadErr) {
    // Fallback to storing dataUrl locally if storage upload fails
    return dataUrl;
  }

  const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
  const publicUrl = `${pub.publicUrl}?v=${Date.now()}`;
  await supabase
    .from('profiles')
    .update({ avatar_url: publicUrl, updated_at: new Date().toISOString() })
    .eq('id', userId);

  return publicUrl;
}

export async function syncUserGarageToSupabase(
  userId: string,
  payload: {
    cars: CarProfile[];
    activeCarId: string;
    wallet: LoyaltyWallet;
    alertSettings: AlertSettings;
    favoriteStationIds: string[];
  }
): Promise<void> {
  if (!supabase) return;
  await supabase.from('user_garage').upsert(
    {
      user_id: userId,
      cars: payload.cars,
      active_car_id: payload.activeCarId,
      loyalty_wallet: payload.wallet,
      alert_settings: payload.alertSettings,
      favorite_station_ids: payload.favoriteStationIds,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
}

export async function saveFillUpToSupabase(
  userId: string,
  entry: Omit<FillUpLog, 'id' | 'loggedAt'>
): Promise<FillUpLog | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('fillup_logs')
    .insert({
      user_id: userId,
      car_id: entry.carId,
      station_id: entry.stationId ?? null,
      station_name: entry.stationName,
      fuel_type: entry.fuelType,
      liters: entry.liters,
      price_per_liter: entry.pricePerLiter,
      total_eur: entry.totalEur,
      saved_vs_median_eur: entry.savedVsMedianEur,
      odometer_km: entry.odometerKm ?? null,
    })
    .select('*')
    .single();

  if (error || !data) return null;
  await supabase.rpc('award_fillup_xp');

  return {
    id: String(data.id),
    carId: String(data.car_id),
    stationId: (data.station_id as string | null) ?? undefined,
    stationName: String(data.station_name),
    fuelType: data.fuel_type as FuelType,
    liters: Number(data.liters),
    pricePerLiter: Number(data.price_per_liter),
    totalEur: Number(data.total_eur),
    savedVsMedianEur: Number(data.saved_vs_median_eur ?? 0),
    odometerKm: typeof data.odometer_km === 'number' ? data.odometer_km : undefined,
    loggedAt: String(data.logged_at),
  };
}

export async function deleteFillUpFromSupabase(id: string): Promise<void> {
  if (!supabase) return;
  await supabase.from('fillup_logs').delete().eq('id', id);
}

export async function submitPriceReportToSupabase(params: {
  stationId: string;
  updates: Array<{ fuelType: FuelType; price: number }>;
  photoVerified: boolean;
  gpsVerified: boolean;
}): Promise<{
  ok: boolean;
  error?: string;
  xp_awarded?: number;
  is_stale_bounty?: boolean;
  new_town_unlocked?: string | null;
  strikes?: number;
  restricted_until?: string | null;
}> {
  if (!supabase) return { ok: false, error: 'offline' };
  const { data, error } = await supabase.rpc('submit_price_report', {
    p_station_id: params.stationId,
    p_updates: params.updates,
    p_photo_verified: params.photoVerified,
    p_gps_verified: params.gpsVerified,
  });
  if (error) return { ok: false, error: error.message };
  return (data ?? { ok: false, error: 'unknown' }) as {
    ok: boolean;
    error?: string;
    xp_awarded?: number;
    is_stale_bounty?: boolean;
    new_town_unlocked?: string | null;
    strikes?: number;
    restricted_until?: string | null;
  };
}

export async function voteStationPriceInSupabase(params: {
  stationId: string;
  fuelType: FuelType;
  vote: 'accurate' | 'wrong';
}): Promise<{
  ok: boolean;
  error?: string;
  rolled_back?: boolean;
  offending_reporter?: string;
  reporter_strikes?: number;
  xp_awarded?: number;
}> {
  if (!supabase) return { ok: false, error: 'offline' };
  const { data, error } = await supabase.rpc('vote_station_price', {
    p_station_id: params.stationId,
    p_fuel_type: params.fuelType,
    p_vote: params.vote,
  });
  if (error) return { ok: false, error: error.message };
  return (data ?? { ok: false, error: 'unknown' }) as {
    ok: boolean;
    error?: string;
    rolled_back?: boolean;
    offending_reporter?: string;
    reporter_strikes?: number;
    xp_awarded?: number;
  };
}

export async function toggleStationPerkInSupabase(
  stationId: string,
  perk: StationPerk
): Promise<StationPerk[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('toggle_station_perk', {
    p_station_id: stationId,
    p_perk: perk,
  });
  if (error || !Array.isArray(data)) return null;
  return data as StationPerk[];
}
