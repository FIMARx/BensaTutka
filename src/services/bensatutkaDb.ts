import { isAuthRetryableFetchError, type User } from '@supabase/supabase-js';
import {
  FUEL_LABELS,
  type AlertSettings,
  type CarProfile,
  type DriverAccount,
  type FillUpLog,
  type FuelType,
  type Garage,
  type LoyaltyWallet,
  type PriceEntry,
  type StationBrand,
  type StationPerk,
} from '../types/fuel';
import { finnishWeekKey } from '../engine/finnishTime';
import { currentStreak } from '../engine/gamification';
import type { DriverStats, LeaderboardDriver, LiveStationMayorRecord } from '../engine/gamification';
import { sentFillUpId, type SavedGarage } from '../engine/garage';
import { applyPriceChanges, type LivePrices, type PriceChange } from '../engine/livePrices';
import type { ReporterModerationRecord } from '../engine/moderation';
import { HISTORY_DAYS, type ReportedPrice } from '../engine/priceHistory';
import { pickStationMayors } from '../engine/stationMayors';
import { fetchAllRows } from './paging';
import { supabase } from './supabaseClient';

/** Far above today's numbers; only there so that a mistake cannot read for ever. */
const MAX_ROWS = 20_000;

function db() {
  if (!supabase) throw new Error('No backend configured');
  return supabase;
}

/** Drivers can write any address into their profile. Other sites would learn who looks at it. */
function ownAvatar(url: string | null): string | undefined {
  if (!url) return undefined;
  const folder = db().storage.from('avatars').getPublicUrl('').data.publicUrl;
  return url.startsWith(folder) || url.startsWith('data:image/') ? url : undefined;
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

// ---------------------------------------------------------------------------------------------
// Prices and stations
// ---------------------------------------------------------------------------------------------

interface StationPriceRow {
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
  source: PriceEntry['source'];
  updated_at: string;
}

const PRICE_COLUMNS =
  'station_id,fuel_type,price,previous_price,reporter_id,reporter_handle,reporter_trust,confirmations,flags,photo_verified,gps_verified,source,updated_at';

function rowToPriceChange(row: StationPriceRow): PriceChange {
  return {
    stationId: row.station_id,
    fuelType: row.fuel_type,
    entry: {
      price: Number(row.price),
      previousPrice: Number(row.previous_price),
      updatedAt: row.updated_at,
      reporter: row.reporter_handle || 'Community',
      reporterId: row.reporter_id ?? undefined,
      reporterTrust: row.reporter_trust,
      confirmations: row.confirmations,
      flags: row.flags,
      photoVerified: row.photo_verified,
      gpsVerified: row.gps_verified,
      source: row.source,
    },
  };
}

export async function fetchLivePrices(): Promise<LivePrices> {
  const rows = await fetchAllRows<StationPriceRow>(
    (from, to) =>
      db().from('station_prices').select(PRICE_COLUMNS).order('station_id').order('fuel_type').range(from, to),
    { maxRows: MAX_ROWS }
  );
  return applyPriceChanges({}, rows.map(rowToPriceChange));
}

/** What one station's prices are now, including which of them are gone. */
export async function fetchStationPrices(stationId: string): Promise<PriceChange[]> {
  const { data, error } = await db().from('station_prices').select(PRICE_COLUMNS).eq('station_id', stationId);
  if (error) throw new Error(error.message);
  const current = (data as StationPriceRow[]).map(rowToPriceChange);
  return (Object.keys(FUEL_LABELS) as FuelType[]).map(
    (fuelType) => current.find((c) => c.fuelType === fuelType) ?? { stationId, fuelType, entry: null }
  );
}

let subscriptions = 0;

export function subscribeToPriceChanges(handlers: {
  onChange: (change: PriceChange) => void;
  /** The connection was away for a while, so changes may have been missed. */
  onReconnect: () => void;
}): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let connectedBefore = false;
  // The client hands out the old channel again for a name that is still being closed.
  const channel = client
    .channel(`bensatutka-live-prices-${++subscriptions}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'station_prices' },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          const { station_id, fuel_type } = payload.old as StationPriceRow;
          handlers.onChange({ stationId: station_id, fuelType: fuel_type, entry: null });
        } else {
          handlers.onChange(rowToPriceChange(payload.new as StationPriceRow));
        }
      }
    )
    .subscribe((status) => {
      if (status !== 'SUBSCRIBED') return;
      if (connectedBefore) handlers.onReconnect();
      connectedBefore = true;
    });

  return () => {
    void client.removeChannel(channel);
  };
}

/** The app ships with the services as they were when the stations were imported at this moment. */
const STATIONS_IMPORTED_AT = '2026-12-21T12:11:00Z';

export async function fetchEditedStationPerks(): Promise<Record<string, StationPerk[]>> {
  const rows = await fetchAllRows<{ id: string; perks: StationPerk[] }>(
    (from, to) =>
      db().from('stations').select('id,perks').gt('updated_at', STATIONS_IMPORTED_AT).order('id').range(from, to),
    { maxRows: MAX_ROWS }
  );
  return Object.fromEntries(rows.map((row) => [row.id, row.perks]));
}

/** Daily prices from the last two weeks of reports; empty when nobody has reported. */
export async function fetchReportedPrices(fuelType: FuelType): Promise<ReportedPrice[]> {
  const since = daysAgo(HISTORY_DAYS);
  return fetchAllRows<ReportedPrice>(
    (from, to) =>
      db()
        .from('price_reports')
        .select('station_id,price,created_at')
        .eq('fuel_type', fuelType)
        .gte('created_at', since)
        .order('created_at')
        .order('id')
        .range(from, to),
    { maxRows: MAX_ROWS }
  );
}

// ---------------------------------------------------------------------------------------------
// Leaderboard and station crowns
// ---------------------------------------------------------------------------------------------

/** This week's most active drivers. The server clears old weeks only when a driver reports again. */
export async function fetchLeaderboard(): Promise<LeaderboardDriver[]> {
  const { data, error } = await db()
    .from('profiles')
    .select('id,handle,avatar_url,xp,weekly_updates,streak_days,last_report_date,visited_cities')
    .eq('weekly_reset_key', finnishWeekKey())
    .order('weekly_updates', { ascending: false })
    .order('xp', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return data.map((row) => ({
    id: row.id as string,
    handle: row.handle as string,
    city: (row.visited_cities as string[])[0] ?? 'Suomi',
    weeklyUpdates: row.weekly_updates as number,
    xp: row.xp as number,
    streakDays: currentStreak(row.streak_days as number, row.last_report_date as string | null),
    avatarDataUrl: ownAvatar(row.avatar_url as string | null),
  }));
}

/** Who has reported most at each station during the last 30 days. */
export async function fetchStationMayors(): Promise<Record<string, LiveStationMayorRecord>> {
  const since = daysAgo(30);
  const reports = await fetchAllRows<{ station_id: string; reporter_id: string | null }>(
    (from, to) =>
      db()
        .from('price_reports')
        .select('station_id,reporter_id')
        .gte('created_at', since)
        .order('created_at')
        .order('id')
        .range(from, to),
    { maxRows: MAX_ROWS }
  );
  const mayors = pickStationMayors(reports);

  const ids = [...new Set(Object.values(mayors).map((mayor) => mayor.reporterId))];
  const drivers = new Map<string, { handle: string; xp: number }>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db().from('profiles').select('id,handle,xp').in('id', ids.slice(i, i + 100));
    if (error) throw new Error(error.message);
    for (const row of data) drivers.set(row.id as string, { handle: row.handle as string, xp: row.xp as number });
  }

  return Object.fromEntries(
    Object.entries(mayors).flatMap(([stationId, mayor]) => {
      const driver = drivers.get(mayor.reporterId);
      return driver ? [[stationId, { ...mayor, ...driver }]] : [];
    })
  );
}

// ---------------------------------------------------------------------------------------------
// The signed-in driver
// ---------------------------------------------------------------------------------------------

export interface DriverRecord {
  account: DriverAccount;
  stats: DriverStats;
  standing?: ReporterModerationRecord;
}

export interface SignedInBundle extends DriverRecord {
  garage: SavedGarage | null;
  fillUpLogs: FillUpLog[];
}

interface ProfileRow {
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
  weekly_chains: StationBrand[];
  daily_date_key: string | null;
  daily_stale_rescues: number;
  daily_photo_scans: number;
  strikes: number;
  false_reports: number;
  restricted_until: string | null;
}

/** The signed-in user, or null when nobody is signed in. Throws when that cannot be told right now. */
async function getSessionUser(): Promise<User | null> {
  const { data, error } = await db().auth.getSession();
  // Without a connection an expired session cannot be renewed; the answer is then "no session"
  // plus this error, although the driver is still signed in.
  if (error && isAuthRetryableFetchError(error)) throw error;
  return data.session?.user ?? null;
}

async function fetchDriverRecord(user: User): Promise<DriverRecord> {
  const since = daysAgo(30);
  const [profile, reports] = await Promise.all([
    db().from('profiles').select('*').eq('id', user.id).single(),
    fetchAllRows<{ station_id: string }>(
      (from, to) =>
        db()
          .from('price_reports')
          .select('station_id')
          .eq('reporter_id', user.id)
          .gte('created_at', since)
          .order('created_at')
          .order('id')
          .range(from, to),
      { maxRows: MAX_ROWS }
    ),
  ]);
  if (profile.error) throw new Error(profile.error.message);
  const row = profile.data as ProfileRow;

  const stationUpdateCounts: Record<string, number> = {};
  for (const { station_id } of reports) {
    stationUpdateCounts[station_id] = (stationUpdateCounts[station_id] ?? 0) + 1;
  }

  return {
    account: {
      id: user.id,
      email: user.email ?? '',
      handle: row.handle,
      emailVerified: Boolean(user.email_confirmed_at),
      trustScore: row.trust_score,
      avatarDataUrl: ownAvatar(row.avatar_url),
    },
    stats: {
      xp: row.xp,
      reportsCount: row.reports_count,
      weeklyUpdates: row.weekly_updates,
      weeklyResetKey: row.weekly_reset_key,
      streakDays: row.streak_days,
      lastReportDateIso: row.last_report_date ?? undefined,
      photoReportsCount: row.photo_reports_count,
      staleBountiesCount: row.stale_bounties_count,
      trollsFlaggedCount: row.trolls_flagged_count,
      fillUpsLoggedCount: row.fillups_logged_count,
      visitedStationIds: row.visited_station_ids,
      visitedCities: row.visited_cities,
      stationUpdateCounts,
      weeklyChainsReported: row.weekly_chains,
      dailyDateKey: row.daily_date_key ?? '',
      dailyStaleRescues: row.daily_stale_rescues,
      dailyPhotoScans: row.daily_photo_scans,
    },
    standing:
      row.strikes > 0
        ? {
            strikes: row.strikes,
            falseReports: row.false_reports,
            restrictedUntilIso: row.restricted_until ?? undefined,
          }
        : undefined,
  };
}

/** Account and statistics only; null when nobody is signed in. */
export async function fetchCurrentDriver(): Promise<DriverRecord | null> {
  const user = await getSessionUser();
  return user && fetchDriverRecord(user);
}

/**
 * Everything the signed-in driver has on the server; null when nobody is signed in. It throws when
 * any part cannot be read, because a missing garage must not be mistaken for an empty one.
 */
export async function fetchCurrentUserBundle(): Promise<SignedInBundle | null> {
  const user = await getSessionUser();
  if (!user) return null;

  const [driver, garage, logs] = await Promise.all([
    fetchDriverRecord(user),
    db().from('user_garage').select('*').eq('user_id', user.id).maybeSingle(),
    db()
      .from('fillup_logs')
      .select('*')
      .eq('user_id', user.id)
      .order('logged_at', { ascending: false })
      .limit(500),
  ]);
  if (garage.error) throw new Error(garage.error.message);
  if (logs.error) throw new Error(logs.error.message);

  return {
    ...driver,
    garage: garage.data && {
      cars: garage.data.cars as CarProfile[],
      activeCarId: garage.data.active_car_id as string | null,
      wallet: garage.data.loyalty_wallet as Partial<LoyaltyWallet>,
      alertSettings: garage.data.alert_settings as Partial<AlertSettings>,
      favoriteStationIds: garage.data.favorite_station_ids as string[],
    },
    fillUpLogs: logs.data.map((row) => ({
      id: String(row.id),
      carId: String(row.car_id),
      stationId: (row.station_id as string | null) ?? undefined,
      stationName: String(row.station_name),
      fuelType: row.fuel_type as FuelType,
      liters: Number(row.liters),
      pricePerLiter: Number(row.price_per_liter),
      totalEur: Number(row.total_eur),
      savedVsMedianEur: Number(row.saved_vs_median_eur ?? 0),
      odometerKm: (row.odometer_km as number | null) ?? undefined,
      loggedAt: String(row.logged_at),
    })),
  };
}

export async function saveGarage(userId: string, garage: Garage): Promise<void> {
  const { error } = await db()
    .from('user_garage')
    .upsert(
      {
        user_id: userId,
        cars: garage.cars,
        active_car_id: garage.activeCarId,
        loyalty_wallet: garage.wallet,
        alert_settings: garage.alertSettings,
        favorite_station_ids: garage.favoriteStationIds,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
  if (error) throw new Error(error.message);
}

const UNIQUE_VIOLATION = '23505';

/** Stores a fill-up that was still waiting on this device. */
export async function sendFillUp(
  userId: string,
  log: FillUpLog
): Promise<ServerAnswer<{ xp_awarded: number }>> {
  const { error, status } = await db()
    .from('fillup_logs')
    .insert({
      id: sentFillUpId(log.id),
      user_id: userId,
      car_id: log.carId,
      station_id: log.stationId ?? null,
      station_name: log.stationName,
      fuel_type: log.fuelType,
      liters: log.liters,
      price_per_liter: log.pricePerLiter,
      total_eur: log.totalEur,
      saved_vs_median_eur: log.savedVsMedianEur,
      odometer_km: log.odometerKm === undefined ? null : Math.round(log.odometerKm),
      logged_at: log.loggedAt,
    });
  // Already there: an earlier attempt got through and only its answer was lost.
  if (error && error.code !== UNIQUE_VIOLATION) {
    return { ok: false, error: status === 0 ? 'no_answer' : 'server_error' };
  }

  const award = await callServer<{ xp_awarded: number }>('award_fillup_xp', {});
  return { ok: true, xp_awarded: award.ok ? award.xp_awarded : 0 };
}

export async function deleteFillUp(id: string): Promise<void> {
  const { error } = await db().from('fillup_logs').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------------------------------------
// Sign-in
// ---------------------------------------------------------------------------------------------

export interface AuthActionResult {
  ok: boolean;
  needsEmailConfirm?: boolean;
  emailNotConfirmed?: boolean;
  alreadyRegistered?: boolean;
  rateLimited?: boolean;
  error?: string;
}

/** Always the start page: it is the only address that the sign-in service allows in its emails. */
export function getAuthRedirectUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/`;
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

/** Signs out on this device. The session is removed first, so this also works without a connection. */
export async function signOutFromSupabase(): Promise<void> {
  await db().auth.signOut({ scope: 'local' });
}

export async function saveHandle(userId: string, handle: string): Promise<'ok' | 'taken' | 'failed'> {
  const { error } = await db()
    .from('profiles')
    .update({ handle, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (!error) return 'ok';
  return error.code === UNIQUE_VIOLATION ? 'taken' : 'failed';
}

/** Stores or removes the profile photo and returns its public address. */
export async function saveAvatar(userId: string, image: Blob | null): Promise<string | undefined> {
  const path = `${userId}/avatar.jpg`;
  const files = db().storage.from('avatars');

  let url: string | null = null;
  if (image) {
    const { error } = await files.upload(path, image, {
      contentType: image.type,
      upsert: true,
      cacheControl: '3600',
    });
    if (error) throw error;
    url = `${files.getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
  }

  const { error } = await db()
    .from('profiles')
    .update({ avatar_url: url, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) throw new Error(error.message);
  if (!image) await files.remove([path]);
  return url ?? undefined;
}

// ---------------------------------------------------------------------------------------------
// Reports, votes and services: the server decides, the app only shows what it answered
// ---------------------------------------------------------------------------------------------

export type ServerAnswer<T> = ({ ok: true } & T) | { ok: false; error: string };

async function callServer<T>(name: string, args: Record<string, unknown>): Promise<ServerAnswer<T>> {
  const { data, error, status } = await db().rpc(name, args);
  if (!error) return data as ServerAnswer<T>;
  if (status === 0) return { ok: false, error: 'no_answer' };
  return { ok: false, error: status === 401 ? 'auth_required' : 'server_error' };
}

export const submitPriceReport = (report: {
  stationId: string;
  updates: Array<{ fuelType: FuelType; price: number }>;
  photoVerified: boolean;
  gpsVerified: boolean;
}) =>
  callServer<{ xp_awarded: number; is_stale_bounty: boolean; new_town_unlocked: string | null }>(
    'submit_price_report',
    {
      p_station_id: report.stationId,
      p_updates: report.updates,
      p_photo_verified: report.photoVerified,
      p_gps_verified: report.gpsVerified,
    }
  );

export const voteStationPrice = (vote: { stationId: string; fuelType: FuelType; vote: 'accurate' | 'wrong' }) =>
  callServer<{ xp_awarded: number; flags?: number; rolled_back?: boolean }>('vote_station_price', {
    p_station_id: vote.stationId,
    p_fuel_type: vote.fuelType,
    p_vote: vote.vote,
  });

const PERK_REFUSALS: Record<string, string> = {
  'Authentication required': 'auth_required',
  'Email verification required': 'email_not_verified',
  'Station not found': 'station_not_found',
};

/** Adds the service, or removes it when the station already has it. */
export async function toggleStationPerk(
  stationId: string,
  perk: StationPerk
): Promise<ServerAnswer<{ perks: StationPerk[] }>> {
  const { data, error, status } = await db().rpc('toggle_station_perk', {
    p_station_id: stationId,
    p_perk: perk,
  });
  if (!error) return { ok: true, perks: data as StationPerk[] };
  if (status === 0) return { ok: false, error: 'no_answer' };
  if (status === 401) return { ok: false, error: 'auth_required' };
  return { ok: false, error: PERK_REFUSALS[error.message] ?? 'server_error' };
}
