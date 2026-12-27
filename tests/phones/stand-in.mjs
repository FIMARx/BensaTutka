// Serves a finished build and answers for the database, so that the checks never touch real data.
// Plain Node 16: it runs inside the old Playwright images.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';

const TYPES = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** Made-up prices for three real stations in Helsinki. */
function prices() {
  const updated_at = new Date(Date.now() - 20 * 60_000).toISOString();
  return [
    ['fi-n-404475753', 1.689],
    ['fi-n-60067916', 1.729],
    ['fi-n-1375995142', 1.799],
  ].map(([station_id, price]) => ({
    station_id,
    fuel_type: '95E10',
    price,
    previous_price: price,
    report_id: 1,
    confirmations: 2,
    flags: 0,
    photo_verified: false,
    gps_verified: true,
    source: 'community',
    updated_at,
  }));
}

/** Monday of this week in Finland, as the real server writes it. */
function weekKey() {
  const today = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Helsinki' }));
  today.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
  return today.toISOString().slice(0, 10);
}

/** Made-up drivers. The first one is signed in (see open-app.mjs); long names show what gets cut. */
function drivers() {
  return ['Test_driver_one', 'Pitkanmatkan_ajaja_9', 'Matti', 'W', 'Tankkaaja_Oulusta', 'Liisa_L'].map(
    (handle, i) => ({
      id: `00000000-0000-4000-8000-00000000000${i + 1}`,
      handle,
      avatar_url: null,
      xp: 12_480 - i * 1_900,
      trust_score: 92,
      reports_count: 148,
      weekly_updates: 23 - i * 3,
      weekly_reset_key: weekKey(),
      streak_days: 5,
      last_report_date: weekKey(),
      photo_reports_count: 12,
      stale_bounties_count: 9,
      trolls_flagged_count: 1,
      fillups_logged_count: 2,
      visited_station_ids: ['fi-n-404475753'],
      visited_cities: ['Helsinki', 'Jyväskylä'],
      weekly_chains: ['ABC'],
      daily_date_key: '',
      daily_stale_rescues: 0,
      daily_photo_scans: 0,
      strikes: 0,
      false_reports: 0,
      restricted_until: null,
    })
  );
}

/** What the database would answer. Everything not listed here is empty. */
function rows(path, wantsOne) {
  if (path === '/rest/v1/station_prices') return prices();
  // Drivers can only read their own row
  if (path === '/rest/v1/profiles') return wantsOne ? drivers()[0] : [];
  if (path === '/rest/v1/rpc/weekly_board') {
    return drivers().map((driver, i) => ({
      handle: driver.handle,
      avatar_url: null,
      updates: driver.weekly_updates,
      league: 6 - i,
      is_me: i === 0,
    }));
  }
  if (path === '/rest/v1/rpc/station_crowns') {
    return [
      { station_id: 'fi-n-404475753', updates: 4, league: 3, is_mine: false },
      { station_id: 'fi-n-60067916', updates: 2, league: 6, is_mine: true },
    ];
  }
  if (path === '/rest/v1/rpc/check_prices') {
    return {
      ok: true,
      atStation: true,
      lines: [{ fuelType: '95E10', result: 'right', reason: null, points: 5 }],
      earned: [{ reason: 'still_right', points: 5, waiting: false, fuelType: '95E10', detail: null }],
      points: 5,
      waiting: 0,
      dailyLimit: false,
      newTown: null,
      wasOld: false,
    };
  }
  if (path === '/rest/v1/rpc/my_blocked_handles') {
    return [];
  }
  if (path === '/rest/v1/rpc/my_league') {
    return {
      ok: true,
      weekKey: weekKey(),
      leagueId: 3,
      leagueSlug: 'gold',
      bestLeagueId: 4,
      groupNo: 1,
      minWeekXp: 50,
      confirmedOnly: false,
      areaBoardOptIn: false,
      lastWeekOutcome: null,
      members: drivers().map((d, i) => ({
        handle: d.handle,
        avatarUrl: null,
        weekXp: 95 - i * 14,
        confirmedXp: 80 - i * 12,
        score: 95 - i * 14,
        isMe: i === 0,
        rank: i + 1,
        zone: i < 2 ? 'promote' : i >= 5 ? 'demote' : 'safe',
      })),
    };
  }
  if (path === '/rest/v1/rpc/area_board') {
    return { ok: true, weekKey: weekKey(), rows: [] };
  }
  if (path === '/rest/v1/rpc/station_price_history') {
    return [];
  }
  if (path === '/rest/v1/chat_settings') {
    return wantsOne ? { last_message_id: 2 } : [{ last_message_id: 2 }];
  }
  if (path === '/rest/v1/rpc/list_chat_messages') {
    return {
      ok: true,
      chatEnabled: true,
      onlineCount: 7,
      myRole: 'user',
      isAdmin: false,
      isBanned: false,
      emailVerified: true,
      reportsCount: 5,
      mutedUntil: null,
      latestMessageId: 2,
      pinnedMessage: {
        id: 1,
        handle: 'Test_driver_one',
        chatRole: 'owner',
        body: 'Muistakaa päivittää tiistain tolppahinnat!',
        createdAt: new Date(Date.now() - 20 * 60_000).toISOString(),
      },
      messages: [
        {
          id: 1,
          handle: 'Test_driver_one',
          avatarUrl: null,
          leagueId: 4,
          finlandRank: 1,
          chatRole: 'user',
          isAdmin: false,
          isMine: true,
          body: 'Espoossa 95E10 taas alle 1,90 € tänään!',
          stationId: 'fi-n-404475753',
          stationName: 'St1 Espoo',
          stationPrice: 1.896,
          fuelType: '95E10',
          reactions: { '🔥': 3, '⛽': 2 },
          myReactions: ['🔥'],
          createdAt: new Date(Date.now() - 20 * 60_000).toISOString(),
        },
        {
          id: 2,
          handle: 'Matti',
          avatarUrl: null,
          leagueId: 3,
          finlandRank: 4,
          chatRole: 'user',
          isAdmin: false,
          isMine: false,
          body: 'Kiitos @Test_driver_one kävin heti tankkaamassa!',
          stationId: null,
          stationName: null,
          stationPrice: null,
          fuelType: null,
          replyTo: { id: 1, handle: 'Test_driver_one', body: 'Espoossa 95E10 taas alle 1,90 € tänään!' },
          reactions: { '⛽': 1 },
          myReactions: [],
          createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
        },
      ],
    };
  }
  if (path === '/rest/v1/rpc/driver_page') {
    const first = drivers()[0];
    return {
      ok: true,
      profile: {
        handle: first.handle,
        avatarUrl: null,
        xp: first.xp,
        reportsCount: first.reports_count,
        weeklyUpdates: first.weekly_updates,
        streakDays: first.streak_days,
        goodWeeks: 4,
        judgedRight: 42,
        judgedWrong: 2,
        photoReportsCount: first.photo_reports_count,
        staleBountiesCount: first.stale_bounties_count,
        trollsFlaggedCount: first.trolls_flagged_count,
        stationsCount: 18,
        citiesCount: 5,
        crownsCount: 11,
        finlandRank: 1,
        weeklyRank: 1,
        memberSince: '2026-01-15T10:00:00.000Z',
        bio: 'Päivittelen pääkaupunkiseudun hintoja työmatkalla.',
        homeTown: 'Espoo',
        carLabel: 'Skoda Octavia 1.5 TSI',
        socials: { instagram: 'bensakuski', youtube: 'bensakuski' },
        socialsPublic: true,
        socialsUnlocked: true,
        confirmedChecksNeeded: 0,
        isSelf: true,
        isBlocked: false,
        isHidden: false,
      },
    };
  }
  if (path === '/rest/v1/rpc/my_weekly_tasks') {
    return [
      { task_key: 'visits_4', kind: 'visits', goal: 4, points: 20, progress: 2, done: false },
      { task_key: 'old_prices_3', kind: 'old_prices', goal: 3, points: 30, progress: 1, done: false },
      { task_key: 'towns_2', kind: 'towns', goal: 2, points: 40, progress: 1, done: false },
    ];
  }
  if (path === '/rest/v1/xp_events') {
    const now = Date.now();
    return [
      {
        id: 101,
        reason: 'price',
        points: 10,
        station_id: 'fi-n-404475753',
        fuel_type: '95E10',
        detail: null,
        created_at: new Date(now - 25 * 60_000).toISOString(),
        confirmed_at: new Date(now - 25 * 60_000).toISOString(),
        revoked_at: null,
      },
      {
        id: 102,
        reason: 'confirmed',
        points: 10,
        station_id: 'fi-n-404475753',
        fuel_type: '95E10',
        detail: null,
        created_at: new Date(now - 25 * 60_000).toISOString(),
        confirmed_at: null,
        revoked_at: null,
      },
      {
        id: 103,
        reason: 'price',
        points: 10,
        station_id: 'fi-n-60067916',
        fuel_type: '95E10',
        detail: null,
        created_at: new Date(now - 6 * 3_600_000).toISOString(),
        confirmed_at: new Date(now - 6 * 3_600_000).toISOString(),
        revoked_at: new Date(now - 3 * 3_600_000).toISOString(),
      },
    ];
  }
  return wantsOne ? null : [];
}

export function startStandIn({ dist, port }) {
  const root = resolve(dist);
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://stand-in').pathname);
    if (path.startsWith('/rest/v1/')) {
      res.setHeader('Content-Type', 'application/json');
      const wantsOne = (req.headers.accept ?? '').includes('vnd.pgrst.object');
      return res.end(JSON.stringify(rows(path, wantsOne)));
    }
    if (path === '/api/weather') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ ok: true, temp: -3, code: 71, wind: 4, isDay: true }));
    }
    if (path === '/api/market') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          ok: true,
          fetchedAt: new Date().toISOString(),
          sekPerEur: 11.24,
          usdPerEur: 1.07,
          brentUsdPerBbl: 87.94,
          brentEurPerLiter: 0.517,
          brentChangePct30d: -4.2,
          brentSeries: [
            { date: '2026-12-10', usdBbl: 91.8, eurLiter: 0.54 },
            { date: '2026-12-18', usdBbl: 89.2, eurLiter: 0.524 },
            { date: '2026-12-26', usdBbl: 87.94, eurLiter: 0.517 },
          ],
        })
      );
    }
    // No offline copy here: requests that pass through a service worker can't be answered by the
    // checks in Safari and Firefox, and would reach the real servers. tests/sw.test.mjs covers it.
    if (path === '/sw.js') {
      res.statusCode = 404;
      return res.end();
    }
    // An empty page of the same site, to save settings before the app starts
    if (path === '/blank') {
      res.setHeader('Content-Type', TYPES['.html']);
      return res.end('<!doctype html><title>Blank</title>');
    }
    const file = join(root, path);
    const inside = file.startsWith(root + sep);
    const send = (name, body) => {
      res.setHeader('Content-Type', TYPES[extname(name)] ?? 'application/octet-stream');
      res.end(body);
    };
    try {
      if (!inside) throw new Error('outside the build');
      send(file, await readFile(file));
    } catch {
      // Unknown paths get the start page, like on the real host
      send('index.html', await readFile(join(root, 'index.html')));
    }
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () =>
      done({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })
    );
  });
}
