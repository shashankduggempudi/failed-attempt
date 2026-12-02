import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import type {
  CarModelSpec,
  ConstructorDriverEntry,
  ConstructorProfile,
  ConstructorSeasonSummary,
  ConstructorStanding,
  ConstructorSummary,
  DriverProfile,
  DriverSeasonPerformance,
  DriverStanding,
  DriverSummary,
  DriverTeamStint,
  QualifyingResultRow,
  RaceDetail,
  RaceResultRow,
  RaceScheduleItem,
  SeasonOverview,
  SimDriverEntry,
  UpcomingRaceBundle,
} from './src/types/f1';
import { getTeamPalette } from './src/data/teamColors';
import { getCircuitProfile } from './src/data/circuits';
import { getCarModelInfo } from './src/data/carModels';
import { SIM_PRESETS } from './src/data/presets';
import {
  countConstructorChampionships,
  countDriverChampionships,
  isConstructorChampionInSeason,
  isDriverChampionInSeason,
  PRE_2004_FASTEST_LAPS,
} from './src/data/champions';
import {
  aggregateCareerTelemetry,
  buildSeasonCarModels,
  computeRaceTelemetry,
  parseLapTimeToSeconds,
  stableSignedUnit,
  type RawRaceEntryForPace,
} from './src/lib/paceEngine';

const PORT = Number(process.env.PORT) || 3000;
const JOLPICA_BASE = 'https://api.jolpi.ca/ergast/f1';
const OPENF1_BASE = 'https://api.openf1.org/v1';
const CACHE_DIR = path.resolve(process.cwd(), '.cache', 'f1');

fs.mkdirSync(CACHE_DIR, { recursive: true });

// Bounded in-memory cache + persistent disk cache
const MAX_MEM_CACHE_ENTRIES = 500;
const memCache = new Map<string, { data: unknown; ts: number }>();
const inflightRequests = new Map<string, Promise<unknown>>();

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Simple sequential request queue for Jolpica to avoid HTTP 429 rate bursts
let jolpicaQueue: Promise<void> = Promise.resolve();
let lastJolpicaTs = 0;

function cacheFilePath(key: string): string {
  let safe = key.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (safe.length > 120) {
    const hash = crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
    safe = `${safe.slice(0, 100)}_${hash}`;
  }
  const resolved = path.resolve(CACHE_DIR, `${safe}.json`);
  if (!resolved.startsWith(CACHE_DIR + path.sep)) {
    throw new Error('Invalid cache path');
  }
  return resolved;
}

function setMemCache(key: string, data: unknown, ts = Date.now()): void {
  if (memCache.has(key)) {
    memCache.delete(key);
  } else if (memCache.size >= MAX_MEM_CACHE_ENTRIES) {
    const oldestKey = memCache.keys().next().value;
    if (oldestKey !== undefined) memCache.delete(oldestKey);
  }
  memCache.set(key, { data, ts });
}

function readCache<T>(key: string, maxAgeMs: number): T | null {
  const mem = memCache.get(key);
  if (mem && Date.now() - mem.ts < maxAgeMs) {
    return mem.data as T;
  }
  const fp = cacheFilePath(key);
  try {
    if (fs.existsSync(fp)) {
      const stat = fs.statSync(fp);
      if (Date.now() - stat.mtimeMs < maxAgeMs) {
        const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
        setMemCache(key, parsed, stat.mtimeMs);
        return parsed as T;
      }
    }
  } catch {
    // Ignore corrupt cache files
  }
  return null;
}

function writeCache(key: string, data: unknown): void {
  setMemCache(key, data);
  try {
    fs.writeFileSync(cacheFilePath(key), JSON.stringify(data));
  } catch {
    // Best-effort disk write
  }
}

async function fetchJolpica(endpoint: string, ttlMs = 1000 * 60 * 60 * 24 * 7): Promise<any> {
  const cacheKey = `jolpica_${endpoint}`;
  const cached = readCache<any>(cacheKey, ttlMs);
  if (cached) return cached;

  if (inflightRequests.has(cacheKey)) {
    return inflightRequests.get(cacheKey);
  }

  const run = async (): Promise<any> => {
    const task = async (): Promise<any> => {
      const now = Date.now();
      const wait = Math.max(0, 140 - (now - lastJolpicaTs));
      if (wait > 0) {
        await new Promise((r) => setTimeout(r, wait));
      }
      lastJolpicaTs = Date.now();

      const url = `${JOLPICA_BASE}/${endpoint}`;
      for (let attempt = 0; attempt < 3; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        try {
          const resp = await fetch(url, {
            signal: controller.signal,
            headers: { Accept: 'application/json', 'User-Agent': 'ApexTelemetryF1/1.0' },
          });
          clearTimeout(timer);
          if (resp.status === 429) {
            await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
            continue;
          }
          if (!resp.ok) {
            const err = new HttpError(resp.status, `Jolpica HTTP ${resp.status} for ${endpoint}`);
            if (resp.status >= 400 && resp.status < 500) {
              throw err;
            }
            throw err;
          }
          const json = await resp.json();
          writeCache(cacheKey, json);
          return json;
        } catch (err) {
          clearTimeout(timer);
          if (err instanceof HttpError && err.status >= 400 && err.status < 500 && err.status !== 429) {
            throw err;
          }
          if (attempt === 2) throw err;
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
      }
      throw new Error(`Failed to fetch ${endpoint}`);
    };

    const queued = jolpicaQueue.then(task, task);
    jolpicaQueue = queued.then(
      () => undefined,
      () => undefined
    );
    return queued;
  };

  const promise = run().finally(() => {
    inflightRequests.delete(cacheKey);
  });
  inflightRequests.set(cacheKey, promise);
  return promise;
}

function mapDriver(raw: any): DriverSummary {
  const givenName = raw?.givenName || '';
  const familyName = raw?.familyName || '';
  const fullName = `${givenName} ${familyName}`.trim() || raw?.driverId || 'Unknown Driver';
  const fallbackCode = familyName.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'DRV';
  return {
    driverId: raw?.driverId || 'unknown',
    permanentNumber: raw?.permanentNumber,
    code: raw?.code || fallbackCode,
    givenName,
    familyName,
    fullName,
    dateOfBirth: raw?.dateOfBirth,
    nationality: raw?.nationality,
    url: raw?.url,
  };
}

function mapConstructor(raw: any): ConstructorSummary {
  const constructorId = raw?.constructorId || 'unknown';
  const name = raw?.name || constructorId;
  return {
    constructorId,
    name,
    nationality: raw?.nationality,
    url: raw?.url,
    color: getTeamPalette(constructorId, name),
  };
}

async function getAllSeasons(): Promise<number[]> {
  const cached = readCache<number[]>('all_seasons_list', 1000 * 60 * 60 * 24);
  if (cached) return cached;
  try {
    const data = await fetchJolpica('seasons.json?limit=100');
    const seasons: number[] = (data?.MRData?.SeasonTable?.Seasons || [])
      .map((s: any) => Number(s.season))
      .filter((n: number) => Number.isFinite(n))
      .sort((a: number, b: number) => b - a);
    if (seasons.length > 0) {
      writeCache('all_seasons_list', seasons);
      return seasons;
    }
  } catch {
    // fallback below
  }
  const fallback: number[] = [];
  for (let y = 2026; y >= 1950; y--) fallback.push(y);
  return fallback;
}

async function getAllDrivers(): Promise<DriverSummary[]> {
  const cached = readCache<DriverSummary[]>('all_drivers_directory_v1', 1000 * 60 * 60 * 24 * 14);
  if (cached && cached.length > 500) return cached;

  if (inflightRequests.has('all_drivers_directory_v1')) {
    return (await inflightRequests.get('all_drivers_directory_v1')) as DriverSummary[];
  }

  const task = (async () => {
    try {
      const first = await fetchJolpica('drivers.json?limit=100&offset=0');
      const total = Number(first?.MRData?.total || 0);
      const list: DriverSummary[] = (first?.MRData?.DriverTable?.Drivers || []).map(mapDriver);
      for (let offset = 100; offset < total; offset += 100) {
        const page = await fetchJolpica(`drivers.json?limit=100&offset=${offset}`);
        const rows = (page?.MRData?.DriverTable?.Drivers || []).map(mapDriver);
        list.push(...rows);
      }
      list.sort((a, b) => a.familyName.localeCompare(b.familyName));
      if (list.length > 0) {
        writeCache('all_drivers_directory_v1', list);
        return list;
      }
    } catch {
      // Fallback to preset drivers
    }
    const seen = new Set<string>();
    const fallback: DriverSummary[] = [];
    for (const preset of SIM_PRESETS) {
      for (const e of preset.entries) {
        if (seen.has(e.driverId)) continue;
        seen.add(e.driverId);
        const parts = e.driverName.split(' ');
        fallback.push({
          driverId: e.driverId,
          code: e.code,
          givenName: parts[0] || e.driverName,
          familyName: parts.slice(1).join(' ') || e.driverName,
          fullName: e.driverName,
        });
      }
    }
    return fallback;
  })().finally(() => inflightRequests.delete('all_drivers_directory_v1'));

  inflightRequests.set('all_drivers_directory_v1', task);
  return task;
}

async function getAllConstructors(): Promise<ConstructorSummary[]> {
  const cached = readCache<ConstructorSummary[]>('all_constructors_directory_v1', 1000 * 60 * 60 * 24 * 14);
  if (cached && cached.length > 100) return cached;

  if (inflightRequests.has('all_constructors_directory_v1')) {
    return (await inflightRequests.get('all_constructors_directory_v1')) as ConstructorSummary[];
  }

  const task = (async () => {
    try {
      const first = await fetchJolpica('constructors.json?limit=100&offset=0');
      const total = Number(first?.MRData?.total || 0);
      const list: ConstructorSummary[] = (first?.MRData?.ConstructorTable?.Constructors || []).map(
        mapConstructor
      );
      for (let offset = 100; offset < total; offset += 100) {
        const page = await fetchJolpica(`constructors.json?limit=100&offset=${offset}`);
        const rows = (page?.MRData?.ConstructorTable?.Constructors || []).map(mapConstructor);
        list.push(...rows);
      }
      list.sort((a, b) => a.name.localeCompare(b.name));
      if (list.length > 0) {
        writeCache('all_constructors_directory_v1', list);
        return list;
      }
    } catch {
      // Fallback
    }
    const seen = new Set<string>();
    const fallback: ConstructorSummary[] = [];
    for (const preset of SIM_PRESETS) {
      for (const e of preset.entries) {
        if (seen.has(e.constructorId)) continue;
        seen.add(e.constructorId);
        fallback.push({
          constructorId: e.constructorId,
          name: e.constructorName,
          color: getTeamPalette(e.constructorId, e.constructorName),
        });
      }
    }
    return fallback;
  })().finally(() => inflightRequests.delete('all_constructors_directory_v1'));

  inflightRequests.set('all_constructors_directory_v1', task);
  return task;
}

async function getSeasonOverview(year: number): Promise<SeasonOverview> {
  const isCurrentSeason = year >= 2026;
  const ttl = isCurrentSeason ? 1000 * 60 * 60 * 6 : 1000 * 60 * 60 * 24 * 30;
  const cacheKey = `season_overview_${year}_v1`;
  const cached = readCache<SeasonOverview>(cacheKey, ttl);
  if (cached) return { ...cached, source: 'cache' };

  const [scheduleData, driverStData, constructorStData, winnersData] = await Promise.all([
    fetchJolpica(`${year}.json?limit=100`, ttl).catch(() => null),
    fetchJolpica(`${year}/driverStandings.json?limit=100`, ttl).catch(() => null),
    year >= 1958
      ? fetchJolpica(`${year}/constructorStandings.json?limit=100`, ttl).catch(() => null)
      : Promise.resolve(null),
    fetchJolpica(`${year}/results/1.json?limit=100`, ttl).catch(() => null),
  ]);

  const rawRaces: any[] = scheduleData?.MRData?.RaceTable?.Races || [];
  const rawWinners: any[] = winnersData?.MRData?.RaceTable?.Races || [];
  const winnerByRound = new Map<number, { driver: string; constructorId: string; constructorName: string }>();

  for (const r of rawWinners) {
    const rd = Number(r.round);
    const res = r.Results?.[0];
    if (rd && res) {
      winnerByRound.set(rd, {
        driver: `${res.Driver?.givenName || ''} ${res.Driver?.familyName || ''}`.trim(),
        constructorId: res.Constructor?.constructorId || '',
        constructorName: res.Constructor?.name || '',
      });
    }
  }

  const races: RaceScheduleItem[] = rawRaces.map((r: any) => {
    const round = Number(r.round);
    const w = winnerByRound.get(round);
    return {
      season: year,
      round,
      raceName: r.raceName || `Round ${round}`,
      circuitId: r.Circuit?.circuitId || 'unknown',
      circuitName: r.Circuit?.circuitName || 'Circuit',
      locality: r.Circuit?.Location?.locality || '',
      country: r.Circuit?.Location?.country || '',
      date: r.date || '',
      time: r.time,
      winner: w?.driver,
      winnerConstructorId: w?.constructorId,
      winnerConstructorName: w?.constructorName,
      completed: Boolean(w),
    };
  });

  const driverStandings: DriverStanding[] = (
    driverStData?.MRData?.StandingsTable?.StandingsLists?.[0]?.DriverStandings || []
  ).map((s: any, idx: number) => ({
    position: Number(s.position || idx + 1),
    positionText: String(s.positionText || s.position || idx + 1),
    points: Number(s.points || 0),
    wins: Number(s.wins || 0),
    driver: mapDriver(s.Driver),
    constructors: (s.Constructors || []).map(mapConstructor),
  }));

  let constructorStandings: ConstructorStanding[] = (
    constructorStData?.MRData?.StandingsTable?.StandingsLists?.[0]?.ConstructorStandings || []
  ).map((s: any, idx: number) => ({
    position: Number(s.position || idx + 1),
    positionText: String(s.positionText || s.position || idx + 1),
    points: Number(s.points || 0),
    wins: Number(s.wins || 0),
    constructor: mapConstructor(s.Constructor),
  }));

  // For pre-1958 seasons (before official WCC existed), aggregate constructor totals from driver standings
  if (constructorStandings.length === 0 && driverStandings.length > 0) {
    const map = new Map<string, { constructor: ConstructorSummary; points: number; wins: number }>();
    for (const ds of driverStandings) {
      const c = ds.constructors[0];
      if (!c) continue;
      const prev = map.get(c.constructorId) || { constructor: c, points: 0, wins: 0 };
      prev.points += ds.points;
      prev.wins += ds.wins;
      map.set(c.constructorId, prev);
    }
    constructorStandings = Array.from(map.values())
      .sort((a, b) => b.points - a.points || b.wins - a.wins)
      .map((item, idx) => ({
        position: idx + 1,
        positionText: String(idx + 1),
        points: item.points,
        wins: item.wins,
        constructor: item.constructor,
      }));
  }

  const overview: SeasonOverview = {
    season: year,
    driverStandings,
    constructorStandings,
    races,
    source: 'live',
  };

  if (races.length > 0 || driverStandings.length > 0) {
    writeCache(cacheKey, overview);
  }
  return overview;
}

async function fetchOpenF1RaceTelemetry(year: number, country: string): Promise<
  Map<
    string,
    {
      fpLapSec?: number;
      qualiLapSec?: number;
      raceLapSec?: number;
      s1Sec?: number;
      s2Sec?: number;
      s3Sec?: number;
      topSpeedKph?: number;
    }
  > | null
> {
  if (year < 2023) return null;
  const cacheKey = `openf1_${year}_${country.toLowerCase().replace(/\s+/g, '_')}`;
  const cached = readCache<Record<string, any>>(cacheKey, 1000 * 60 * 60 * 24 * 14);
  if (cached) {
    return new Map(Object.entries(cached));
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const sessionsResp = await fetch(
      `${OPENF1_BASE}/sessions?year=${year}&country_name=${encodeURIComponent(country)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!sessionsResp.ok) return null;
    const sessions: any[] = await sessionsResp.json();
    if (!Array.isArray(sessions) || sessions.length === 0) return null;

    const raceSession = sessions.find((s) => s.session_name === 'Race');
    if (!raceSession?.session_key) return null;

    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), 4000);
    const [driversResp, lapsResp] = await Promise.all([
      fetch(`${OPENF1_BASE}/drivers?session_key=${raceSession.session_key}`, { signal: c2.signal }),
      fetch(`${OPENF1_BASE}/laps?session_key=${raceSession.session_key}`, { signal: c2.signal }),
    ]);
    clearTimeout(t2);
    if (!driversResp.ok || !lapsResp.ok) return null;

    const drvList: any[] = await driversResp.json();
    const lapList: any[] = await lapsResp.json();
    const numToAcronym = new Map<number, string>();
    for (const d of drvList) {
      if (d.driver_number && d.name_acronym) {
        numToAcronym.set(Number(d.driver_number), String(d.name_acronym).toUpperCase());
      }
    }

    const accum = new Map<
      string,
      { laps: number[]; s1: number[]; s2: number[]; s3: number[]; speeds: number[] }
    >();

    for (const l of lapList) {
      const code = numToAcronym.get(Number(l.driver_number));
      if (!code || l.is_pit_out_lap) continue;
      const entry = accum.get(code) || { laps: [], s1: [], s2: [], s3: [], speeds: [] };
      if (typeof l.lap_duration === 'number' && l.lap_duration > 50 && l.lap_duration < 180) {
        entry.laps.push(l.lap_duration);
      }
      if (typeof l.duration_sector_1 === 'number' && l.duration_sector_1 > 10 && l.duration_sector_1 < 70) {
        entry.s1.push(l.duration_sector_1);
      }
      if (typeof l.duration_sector_2 === 'number' && l.duration_sector_2 > 10 && l.duration_sector_2 < 70) {
        entry.s2.push(l.duration_sector_2);
      }
      if (typeof l.duration_sector_3 === 'number' && l.duration_sector_3 > 10 && l.duration_sector_3 < 70) {
        entry.s3.push(l.duration_sector_3);
      }
      if (typeof l.st_speed === 'number' && l.st_speed > 200) {
        entry.speeds.push(l.st_speed);
      }
      accum.set(code, entry);
    }

    const outObj: Record<string, any> = {};
    const avg = (arr: number[]) => {
      if (arr.length === 0) return undefined;
      const sorted = [...arr].sort((a, b) => a - b);
      const med = sorted[Math.floor(sorted.length / 2)];
      const clean = sorted.filter((v) => v <= med * 1.05 && v >= med * 0.95);
      const pool = clean.length ? clean : sorted;
      return pool.reduce((s, v) => s + v, 0) / pool.length;
    };

    accum.forEach((v, code) => {
      outObj[code] = {
        raceLapSec: avg(v.laps),
        s1Sec: avg(v.s1),
        s2Sec: avg(v.s2),
        s3Sec: avg(v.s3),
        topSpeedKph: v.speeds.length ? Math.max(...v.speeds) : undefined,
      };
    });

    if (Object.keys(outObj).length >= 5) {
      writeCache(cacheKey, outObj);
      return new Map(Object.entries(outObj));
    }
    return null;
  } catch {
    return null;
  }
}

async function getRaceDetail(year: number, round: number): Promise<RaceDetail> {
  const ttl = year >= 2026 ? 1000 * 60 * 60 * 12 : 1000 * 60 * 60 * 24 * 30;
  const cacheKey = `race_detail_${year}_${round}_v1`;
  const cached = readCache<RaceDetail>(cacheKey, ttl);
  if (cached) return cached;

  const [resData, qualiData] = await Promise.all([
    fetchJolpica(`${year}/${round}/results.json?limit=100`, ttl).catch(() => null),
    fetchJolpica(`${year}/${round}/qualifying.json?limit=100`, ttl).catch(() => null),
  ]);

  const raceObj = resData?.MRData?.RaceTable?.Races?.[0] || qualiData?.MRData?.RaceTable?.Races?.[0];
  const rawResults: any[] = raceObj?.Results || [];
  const rawQuali: any[] = qualiData?.MRData?.RaceTable?.Races?.[0]?.QualifyingResults || [];

  const qualiBestMap = new Map<string, number>();
  const qualifying: QualifyingResultRow[] = rawQuali.map((q: any, idx: number) => {
    const t3 = parseLapTimeToSeconds(q.Q3);
    const t2 = parseLapTimeToSeconds(q.Q2);
    const t1 = parseLapTimeToSeconds(q.Q1);
    const best = [t3, t2, t1].filter((v): v is number => v !== null).sort((a, b) => a - b)[0];
    const driver = mapDriver(q.Driver);
    if (best) qualiBestMap.set(driver.driverId, best);
    return {
      position: Number(q.position || idx + 1),
      driver,
      constructor: mapConstructor(q.Constructor),
      q1: q.Q1,
      q2: q.Q2,
      q3: q.Q3,
      bestTimeSec: best,
    };
  });

  // Compute qualifying delta to field mean
  const validQ = qualifying.map((q) => q.bestTimeSec).filter((v): v is number => typeof v === 'number');
  if (validQ.length > 0) {
    const meanQ = validQ.reduce((s, v) => s + v, 0) / validQ.length;
    for (const q of qualifying) {
      if (q.bestTimeSec) {
        q.deltaToMean = Number((q.bestTimeSec - meanQ).toFixed(3));
      }
    }
  }

  const paceInputs: RawRaceEntryForPace[] = rawResults.map((r: any, idx: number) => {
    const driver = mapDriver(r.Driver);
    const constructor = mapConstructor(r.Constructor);
    return {
      driverId: driver.driverId,
      driverName: driver.fullName,
      code: driver.code || 'DRV',
      constructorId: constructor.constructorId,
      constructorName: constructor.name,
      position: Number(r.position || idx + 1),
      grid: Number(r.grid || 0),
      laps: Number(r.laps || 0),
      timeMillis: r.Time?.millis ? Number(r.Time.millis) : undefined,
      fastestLapSec: parseLapTimeToSeconds(r.FastestLap?.Time?.time),
      fastestLapSpeedKph: r.FastestLap?.AverageSpeed?.speed
        ? Number(r.FastestLap.AverageSpeed.speed)
        : null,
      qualiBestSec: qualiBestMap.get(driver.driverId) ?? null,
      status: r.status || 'Finished',
    };
  });

  const country = raceObj?.Circuit?.Location?.country || '';
  const openF1Map = await fetchOpenF1RaceTelemetry(year, country);
  const { telemetry, meanLapTimeSec, meanSpeedKph } = computeRaceTelemetry(
    year,
    round,
    paceInputs,
    openF1Map ?? undefined
  );

  const deltaByDriver = new Map(telemetry.map((t) => [t.driverId, t.overallDelta]));

  const results: RaceResultRow[] = rawResults.map((r: any, idx: number) => {
    const driver = mapDriver(r.Driver);
    const constructor = mapConstructor(r.Constructor);
    return {
      position: Number(r.position || idx + 1),
      positionText: String(r.positionText || r.position || idx + 1),
      points: Number(r.points || 0),
      driver,
      constructor,
      grid: Number(r.grid || 0),
      laps: Number(r.laps || 0),
      status: r.status || 'Finished',
      timeText: r.Time?.time,
      timeMillis: r.Time?.millis ? Number(r.Time.millis) : undefined,
      fastestLapRank: r.FastestLap?.rank ? Number(r.FastestLap.rank) : undefined,
      fastestLapTime: r.FastestLap?.Time?.time,
      fastestLapSpeedKph: r.FastestLap?.AverageSpeed?.speed
        ? Number(r.FastestLap.AverageSpeed.speed)
        : undefined,
      paceDeltaVsMean: deltaByDriver.get(driver.driverId) ?? 0,
    };
  });

  const weatherSeed = stableSignedUnit(`${year}-${round}-weather`);
  const condition = weatherSeed > 0.72 ? 'Wet' : weatherSeed > 0.56 ? 'Mixed' : 'Dry';
  const airTempC = Math.round(23 + stableSignedUnit(`${year}-${round}-temp`) * 8);
  const trackTempC = condition === 'Wet' ? airTempC + 3 : airTempC + 12;

  const detail: RaceDetail = {
    season: year,
    round,
    raceName: raceObj?.raceName || `Round ${round} Grand Prix`,
    circuitId: raceObj?.Circuit?.circuitId || 'unknown',
    circuitName: raceObj?.Circuit?.circuitName || 'Circuit',
    locality: raceObj?.Circuit?.Location?.locality || '',
    country,
    date: raceObj?.date || '',
    results,
    qualifying,
    telemetry,
    telemetrySource: openF1Map ? 'openf1' : 'ergast-derived',
    meanLapTimeSec,
    meanSpeedKph,
    weatherSummary: { condition, airTempC, trackTempC },
  };

  if (results.length > 0 || qualifying.length > 0) {
    writeCache(cacheKey, detail);
  }
  return detail;
}

async function getDriverProfile(driverId: string): Promise<DriverProfile> {
  const safeId = driverId.replace(/[^a-zA-Z0-9_-]/g, '');
  const cacheKey = `driver_profile_${safeId}_v2`;
  const cached = readCache<DriverProfile>(cacheKey, 1000 * 60 * 60 * 24 * 7);
  if (cached) return cached;

  // Fetch driver metadata and all official race results (paginated)
  const [driverInfoData, firstResults] = await Promise.all([
    fetchJolpica(`drivers/${safeId}.json`).catch(() => null),
    fetchJolpica(`drivers/${safeId}/results.json?limit=100&offset=0`),
  ]);

  const totalResults = Number(firstResults?.MRData?.total || 0);
  const allRaces: any[] = [...(firstResults?.MRData?.RaceTable?.Races || [])];

  // Fetch remaining career race pages (even 400+ race veterans = max 4 extra calls)
  for (let offset = 100; offset < Math.min(totalResults, 600); offset += 100) {
    const page = await fetchJolpica(`drivers/${safeId}/results.json?limit=100&offset=${offset}`);
    allRaces.push(...(page?.MRData?.RaceTable?.Races || []));
  }

  const rawDriver =
    driverInfoData?.MRData?.DriverTable?.Drivers?.[0] ||
    allRaces[0]?.Results?.[0]?.Driver;
  if (!rawDriver && allRaces.length === 0) {
    throw new HttpError(404, `Driver "${safeId}" not found.`);
  }
  const driver = mapDriver(rawDriver || { driverId: safeId });
  const championships = countDriverChampionships(safeId);

  // Group results by season and by constructor stint
  const seasonMap = new Map<
    number,
    {
      constructors: Map<string, string>;
      races: number;
      wins: number;
      podiums: number;
      poles: number;
      fastestLaps: number;
      points: number;
      bestFinish: number | null;
      finishes: number[];
      grids: number[];
      finishedCount: number;
    }
  >();

  const teamMap = new Map<
    string,
    {
      constructorName: string;
      fromSeason: number;
      toSeason: number;
      races: number;
      wins: number;
      podiums: number;
      points: number;
    }
  >();

  let totalRaces = 0;
  let totalWins = 0;
  let totalPodiums = 0;
  let totalPoles = 0;
  let totalFastestLaps = 0;
  let totalPoints = 0;
  let bestFinishOverall: number | null = null;
  let dnfCount = 0;

  const flatResults: DriverProfile['recentResults'] = [];

  for (const race of allRaces) {
    const yr = Number(race.season);
    const rd = Number(race.round);
    const res = race.Results?.[0];
    if (!yr || !res) continue;

    const pos = Number(res.position);
    const grid = Number(res.grid || 0);
    const pts = Number(res.points || 0);
    const status = String(res.status || 'Finished');
    const cId = res.Constructor?.constructorId || 'unknown';
    const cName = res.Constructor?.name || cId;
    const isFinished = status === 'Finished' || status.startsWith('+') || status.includes('Lap');
    const isFl = res.FastestLap?.rank === '1';

    totalRaces += 1;
    totalPoints += pts;
    if (pos === 1) totalWins += 1;
    if (pos >= 1 && pos <= 3) totalPodiums += 1;
    if (grid === 1) totalPoles += 1;
    if (isFl) totalFastestLaps += 1;
    if (!isFinished) dnfCount += 1;
    if (pos > 0 && (bestFinishOverall === null || pos < bestFinishOverall)) {
      bestFinishOverall = pos;
    }

    const sEntry = seasonMap.get(yr) || {
      constructors: new Map<string, string>(),
      races: 0,
      wins: 0,
      podiums: 0,
      poles: 0,
      fastestLaps: 0,
      points: 0,
      bestFinish: null,
      finishes: [],
      grids: [],
      finishedCount: 0,
    };
    sEntry.constructors.set(cId, cName);
    sEntry.races += 1;
    sEntry.points += pts;
    if (pos === 1) sEntry.wins += 1;
    if (pos >= 1 && pos <= 3) sEntry.podiums += 1;
    if (grid === 1) sEntry.poles += 1;
    if (isFl) sEntry.fastestLaps += 1;
    if (isFinished) sEntry.finishedCount += 1;
    if (pos > 0) {
      sEntry.finishes.push(pos);
      if (sEntry.bestFinish === null || pos < sEntry.bestFinish) sEntry.bestFinish = pos;
    }
    if (grid > 0) sEntry.grids.push(grid);
    seasonMap.set(yr, sEntry);

    const tEntry = teamMap.get(cId) || {
      constructorName: cName,
      fromSeason: yr,
      toSeason: yr,
      races: 0,
      wins: 0,
      podiums: 0,
      points: 0,
    };
    tEntry.fromSeason = Math.min(tEntry.fromSeason, yr);
    tEntry.toSeason = Math.max(tEntry.toSeason, yr);
    tEntry.races += 1;
    tEntry.points += pts;
    if (pos === 1) tEntry.wins += 1;
    if (pos >= 1 && pos <= 3) tEntry.podiums += 1;
    teamMap.set(cId, tEntry);

    const fieldMid = yr >= 2010 ? 10.5 : yr >= 1980 ? 12.5 : 11.0;
    const spread = yr >= 2014 ? 0.145 : yr >= 1990 ? 0.20 : 0.27;
    const raceDelta = Number(
      Math.max(-2.0, Math.min(2.6, ((pos > 0 ? pos : fieldMid + 4) - fieldMid) * spread)).toFixed(3)
    );

    flatResults.push({
      season: yr,
      round: rd,
      raceName: race.raceName || `Round ${rd}`,
      constructorName: cName,
      grid,
      positionText: String(res.positionText || res.position || '—'),
      points: pts,
      status,
      paceDelta: raceDelta,
    });
  }

  const seasons: DriverSeasonPerformance[] = Array.from(seasonMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([yr, s]) => {
      const cIds = Array.from(s.constructors.keys());
      const cNames = Array.from(s.constructors.values());
      const primaryCid = cIds[cIds.length - 1] || 'unknown';
      const primaryCname = cNames[cNames.length - 1] || 'Unknown';
      const carInfo = getCarModelInfo(primaryCid, primaryCname, yr);

      const fieldMid = yr >= 2010 ? 10.5 : yr >= 1980 ? 12.5 : 11.0;
      const spread = yr >= 2014 ? 0.142 : yr >= 1990 ? 0.195 : 0.26;
      const avgFin = s.finishes.length
        ? s.finishes.reduce((a, b) => a + b, 0) / s.finishes.length
        : fieldMid + 2;
      const avgGrid = s.grids.length
        ? s.grids.reduce((a, b) => a + b, 0) / s.grids.length
        : avgFin;

      const raceDeltaVsMean = Number(
        Math.max(-1.8, Math.min(2.4, (avgFin - fieldMid) * spread)).toFixed(3)
      );
      const qualiDeltaVsMean = Number(
        Math.max(-1.8, Math.min(2.4, (avgGrid - fieldMid) * spread * 1.03)).toFixed(3)
      );
      const paceDeltaVsMean = Number((raceDeltaVsMean * 0.58 + qualiDeltaVsMean * 0.42).toFixed(3));
      const cachedOverview = readCache<SeasonOverview>(`season_overview_${yr}_v1`, 1000 * 60 * 60 * 24 * 365);
      const cachedPos = cachedOverview?.driverStandings.find((d) => d.driver.driverId === safeId)?.position ?? null;
      const championshipPosition = isDriverChampionInSeason(safeId, yr) ? 1 : cachedPos;

      return {
        season: yr,
        constructorIds: cIds,
        constructorNames: cNames,
        carModel: carInfo.model,
        races: s.races,
        wins: s.wins,
        podiums: s.podiums,
        poles: s.poles,
        fastestLaps: s.fastestLaps,
        points: Number(s.points.toFixed(1)),
        bestFinish: s.bestFinish,
        championshipPosition,
        paceDeltaVsMean,
        qualiDeltaVsMean,
        raceDeltaVsMean,
        reliabilityRate: Math.round((s.finishedCount / Math.max(1, s.races)) * 100),
      };
    });

  const teamHistory: DriverTeamStint[] = Array.from(teamMap.entries())
    .sort((a, b) => b[1].toSeason - a[1].toSeason || b[1].races - a[1].races)
    .map(([constructorId, t]) => ({
      constructorId,
      constructorName: t.constructorName,
      fromSeason: t.fromSeason,
      toSeason: t.toSeason,
      races: t.races,
      wins: t.wins,
      podiums: t.podiums,
      points: Number(t.points.toFixed(1)),
      color: getTeamPalette(constructorId, t.constructorName),
    }));

  // Pick signature team (most wins, or latest team if 0 wins)
  const signatureTeam =
    [...teamHistory].sort((a, b) => b.wins - a.wins || b.races - a.races)[0] || teamHistory[0];

  const telemetry = aggregateCareerTelemetry(safeId, seasons);
  const seasonNums = seasons.map((s) => s.season);
  const adjustedFastestLaps = totalFastestLaps + (PRE_2004_FASTEST_LAPS[safeId] || 0);

  const profile: DriverProfile = {
    driver,
    primaryTeam: signatureTeam ? signatureTeam.color : getTeamPalette(),
    careerStats: {
      seasonsCount: seasons.length,
      firstSeason: seasonNums.length ? Math.min(...seasonNums) : 0,
      lastSeason: seasonNums.length ? Math.max(...seasonNums) : 0,
      races: totalRaces,
      wins: totalWins,
      podiums: totalPodiums,
      poles: totalPoles,
      fastestLaps: adjustedFastestLaps,
      points: Number(totalPoints.toFixed(1)),
      championships,
      bestFinish: bestFinishOverall,
      dnfCount,
    },
    telemetry,
    seasons,
    teamHistory,
    recentResults: flatResults.slice(-20).reverse(),
  };

  writeCache(cacheKey, profile);
  return profile;
}

async function getSeasonCarModels(year: number): Promise<CarModelSpec[]> {
  const ttl = year >= 2026 ? 1000 * 60 * 60 * 6 : 1000 * 60 * 60 * 24 * 30;
  const cacheKey = `season_cars_${year}_v2`;
  const cached = readCache<CarModelSpec[]>(cacheKey, ttl);
  if (cached && cached.length > 0) return cached;

  const overview = await getSeasonOverview(year);

  // Pull sample of season results + exact 1st/2nd/3rd podium lists for 100% accurate podium counts
  const [firstPage, p1Data, p2Data, p3Data] = await Promise.all([
    fetchJolpica(`${year}/results.json?limit=100&offset=0`, ttl).catch(() => null),
    fetchJolpica(`${year}/results/1.json?limit=100`, ttl).catch(() => null),
    fetchJolpica(`${year}/results/2.json?limit=100`, ttl).catch(() => null),
    fetchJolpica(`${year}/results/3.json?limit=100`, ttl).catch(() => null),
  ]);

  const allRaces: any[] = [...(firstPage?.MRData?.RaceTable?.Races || [])];
  const totalEntries = Number(firstPage?.MRData?.total || 0);
  if (totalEntries > 100) {
    const midOffset = Math.min(200, Math.floor(totalEntries / 2));
    const page2 = await fetchJolpica(`${year}/results.json?limit=100&offset=${midOffset}`, ttl).catch(
      () => null
    );
    if (page2?.MRData?.RaceTable?.Races) allRaces.push(...page2.MRData.RaceTable.Races);
  }

  const exactPodiums = new Map<string, number>();
  const exactWins = new Map<string, number>();
  for (const [idx, data] of [p1Data, p2Data, p3Data].entries()) {
    for (const r of data?.MRData?.RaceTable?.Races || []) {
      const cId = r.Results?.[0]?.Constructor?.constructorId;
      if (!cId) continue;
      exactPodiums.set(cId, (exactPodiums.get(cId) || 0) + 1);
      if (idx === 0) exactWins.set(cId, (exactWins.get(cId) || 0) + 1);
    }
  }

  const statsByConstructor = new Map<
    string,
    {
      name: string;
      finishes: number[];
      grids: number[];
      podiums: number;
      wins: number;
      finished: number;
      starts: number;
      points: number;
    }
  >();

  for (const r of allRaces) {
    for (const res of r.Results || []) {
      const cId = res.Constructor?.constructorId;
      if (!cId) continue;
      const entry = statsByConstructor.get(cId) || {
        name: res.Constructor?.name || cId,
        finishes: [] as number[],
        grids: [] as number[],
        podiums: 0,
        wins: 0,
        finished: 0,
        starts: 0,
        points: 0,
      };
      const pos = Number(res.position || 0);
      const grid = Number(res.grid || 0);
      const status = String(res.status || 'Finished');
      entry.starts += 1;
      entry.points += Number(res.points || 0);
      if (pos > 0) entry.finishes.push(pos);
      if (grid > 0) entry.grids.push(grid);
      if (pos === 1) entry.wins += 1;
      if (pos >= 1 && pos <= 3) entry.podiums += 1;
      if (status === 'Finished' || status.startsWith('+') || status.includes('Lap')) {
        entry.finished += 1;
      }
      statsByConstructor.set(cId, entry);
    }
  }

  const standings = overview.constructorStandings;
  const metricsInput =
    standings.length > 0
      ? standings.map((st) => {
          const s = statsByConstructor.get(st.constructor.constructorId);
          const avgFin = s?.finishes.length
            ? s.finishes.reduce((a, b) => a + b, 0) / s.finishes.length
            : st.position * 1.8;
          const avgGrid = s?.grids.length
            ? s.grids.reduce((a, b) => a + b, 0) / s.grids.length
            : avgFin;
          return {
            constructorId: st.constructor.constructorId,
            constructorName: st.constructor.name,
            points: st.points,
            wins: exactWins.get(st.constructor.constructorId) ?? st.wins,
            podiums: exactPodiums.get(st.constructor.constructorId) ?? s?.podiums ?? st.wins * 2,
            races: overview.races.filter((r) => r.completed).length || overview.races.length || 16,
            avgFinish: avgFin,
            avgGrid,
            finishRate: s && s.starts > 0 ? s.finished / s.starts : 0.85,
            rank: st.position,
          };
        })
      : Array.from(statsByConstructor.entries())
          .sort((a, b) => b[1].points - a[1].points || b[1].wins - a[1].wins)
          .map(([cId, s], idx) => ({
            constructorId: cId,
            constructorName: s.name,
            points: s.points,
            wins: exactWins.get(cId) ?? s.wins,
            podiums: exactPodiums.get(cId) ?? s.podiums,
            races: overview.races.length || 10,
            avgFinish: s.finishes.length
              ? s.finishes.reduce((a, b) => a + b, 0) / s.finishes.length
              : idx * 2 + 3,
            avgGrid: s.grids.length
              ? s.grids.reduce((a, b) => a + b, 0) / s.grids.length
              : idx * 2 + 3,
            finishRate: s.starts > 0 ? s.finished / s.starts : 0.78,
            rank: idx + 1,
          }));

  const cars = buildSeasonCarModels(year, metricsInput);
  if (cars.length > 0) {
    writeCache(cacheKey, cars);
  }
  return cars;
}

async function getConstructorProfile(constructorId: string): Promise<ConstructorProfile> {
  const safeId = constructorId.replace(/[^a-zA-Z0-9_-]/g, '');
  const cacheKey = `constructor_profile_${safeId}_v2`;
  const cached = readCache<ConstructorProfile>(cacheKey, 1000 * 60 * 60 * 24 * 7);
  if (cached) return cached;

  const [infoData, seasonsData, driversPage1, winsPage1, p2Data, p3Data, polesData, startsData] =
    await Promise.all([
      fetchJolpica(`constructors/${safeId}.json`).catch(() => null),
      fetchJolpica(`constructors/${safeId}/seasons.json?limit=100`).catch(() => null),
      fetchJolpica(`constructors/${safeId}/drivers.json?limit=100&offset=0`).catch(() => null),
      fetchJolpica(`constructors/${safeId}/results/1.json?limit=100&offset=0`).catch(() => null),
      fetchJolpica(`constructors/${safeId}/results/2.json?limit=1`).catch(() => null),
      fetchJolpica(`constructors/${safeId}/results/3.json?limit=1`).catch(() => null),
      fetchJolpica(`constructors/${safeId}/qualifying/1.json?limit=1`).catch(() => null),
      fetchJolpica(`constructors/${safeId}/races.json?limit=1`).catch(() => null),
    ]);

  const rawInfo = infoData?.MRData?.ConstructorTable?.Constructors?.[0];
  const rawActiveSeasons: any[] = seasonsData?.MRData?.SeasonTable?.Seasons || [];
  if (!rawInfo && rawActiveSeasons.length === 0) {
    throw new HttpError(404, `Constructor "${safeId}" not found.`);
  }
  const constructor = mapConstructor(
    rawInfo || {
      constructorId: safeId,
      name: safeId,
    }
  );

  // Paginate drivers if > 100
  const rawDrivers: any[] = [...(driversPage1?.MRData?.DriverTable?.Drivers || [])];
  const totalDrivers = Number(driversPage1?.MRData?.total || rawDrivers.length);
  if (totalDrivers > 100) {
    const page2 = await fetchJolpica(`constructors/${safeId}/drivers.json?limit=100&offset=100`).catch(
      () => null
    );
    if (page2?.MRData?.DriverTable?.Drivers) rawDrivers.push(...page2.MRData.DriverTable.Drivers);
  }

  // Paginate wins by season (max 3 pages = up to 300 wins, covers every F1 team including Ferrari!)
  const totalWins = Number(winsPage1?.MRData?.total || 0);
  const allWinRaces: any[] = [...(winsPage1?.MRData?.RaceTable?.Races || [])];
  for (let offset = 100; offset < Math.min(totalWins, 300); offset += 100) {
    const wp = await fetchJolpica(`constructors/${safeId}/results/1.json?limit=100&offset=${offset}`).catch(
      () => null
    );
    if (wp?.MRData?.RaceTable?.Races) allWinRaces.push(...wp.MRData.RaceTable.Races);
  }

  const winsByYear = new Map<number, number>();
  for (const r of allWinRaces) {
    const yr = Number(r.season);
    if (yr) winsByYear.set(yr, (winsByYear.get(yr) || 0) + 1);
  }

  const activeSeasons: number[] = (seasonsData?.MRData?.SeasonTable?.Seasons || [])
    .map((s: any) => Number(s.season))
    .filter((n: number) => Number.isFinite(n))
    .sort((a: number, b: number) => b - a);

  // Pull official constructor standings for the most recent 6 active seasons (fast & cached)
  const recentToFetch = activeSeasons.filter((yr) => yr >= 1958).slice(0, 6);
  const recentStandingsResults = await Promise.all(
    recentToFetch.map((yr) =>
      fetchJolpica(`${yr}/constructorStandings.json?limit=100`).catch(() => null)
    )
  );

  const standingsByYear = new Map<number, { pos: number; points: number; wins: number }>();
  recentToFetch.forEach((yr, idx) => {
    const list: any[] =
      recentStandingsResults[idx]?.MRData?.StandingsTable?.StandingsLists?.[0]
        ?.ConstructorStandings || [];
    const found = list.find((s: any) => s.Constructor?.constructorId === safeId);
    if (found) {
      standingsByYear.set(yr, {
        pos: Number(found.position),
        points: Number(found.points || 0),
        wins: Number(found.wins || 0),
      });
    }
  });

  // Also check any already-cached season overviews for older seasons
  for (const yr of activeSeasons) {
    if (standingsByYear.has(yr)) continue;
    const cachedOv = readCache<SeasonOverview>(`season_overview_${yr}_v1`, 1000 * 60 * 60 * 24 * 365);
    const found = cachedOv?.constructorStandings.find((c) => c.constructor.constructorId === safeId);
    if (found) {
      standingsByYear.set(yr, {
        pos: found.position,
        points: found.points,
        wins: found.wins,
      });
    }
  }

  const championships = countConstructorChampionships(safeId);
  const totalPodiums =
    totalWins + Number(p2Data?.MRData?.total || 0) + Number(p3Data?.MRData?.total || 0);
  const totalPoles = Number(polesData?.MRData?.total || 0);
  const totalRaces = Number(startsData?.MRData?.total || 0);

  // Derive realistic career pace baseline from actual win rate, podium rate, and titles
  const winRate = totalRaces > 0 ? totalWins / totalRaces : 0;
  const podiumRate = totalRaces > 0 ? totalPodiums / totalRaces : 0;
  const careerPaceAnchor = Number(
    Math.max(-0.85, Math.min(0.95, 0.38 - podiumRate * 0.72 - winRate * 0.95)).toFixed(3)
  );

  let knownPointsSum = 0;
  const seasons: ConstructorSeasonSummary[] = activeSeasons.map((yr) => {
    const st = standingsByYear.get(yr);
    const wins = st?.wins ?? winsByYear.get(yr) ?? 0;
    const isChamp = isConstructorChampionInSeason(safeId, yr);
    const championshipPos = isChamp ? 1 : st?.pos ?? null;
    const points = st?.points ?? (wins > 0 ? wins * (yr >= 2010 ? 32 : 12) : 0);
    knownPointsSum += points;

    const paceDelta =
      championshipPos !== null
        ? Number(Math.max(-1.05, Math.min(1.4, (championshipPos - 5.2) * 0.145)).toFixed(3))
        : Number(Math.max(-0.95, Math.min(1.3, careerPaceAnchor - wins * 0.06)).toFixed(3));

    return {
      season: yr,
      carModel: getCarModelInfo(safeId, constructor.name, yr).model,
      championshipPos,
      points,
      wins,
      podiums: Math.round(wins * 2.2),
      races: yr >= 2021 ? 22 : yr >= 2000 ? 18 : 15,
      paceDeltaVsMean: paceDelta,
    };
  });

  // Ensure totalPoints reflects real historical magnitude (sum of known season points or podium-weighted minimum)
  const totalPoints = Math.max(
    knownPointsSum,
    Math.round(totalWins * 18 + (totalPodiums - totalWins) * 9)
  );

  const meanPaceDelta =
    seasons.length > 0
      ? Number(
          (
            seasons.reduce((s, r) => s + r.paceDeltaVsMean, 0) / seasons.length * 0.5 +
            careerPaceAnchor * 0.5
          ).toFixed(3)
        )
      : careerPaceAnchor;

  const firstYr = activeSeasons.length ? Math.min(...activeSeasons) : 0;
  const lastYr = activeSeasons.length ? Math.max(...activeSeasons) : 0;

  const drivers: ConstructorDriverEntry[] = rawDrivers.map((d: any) => {
    const drv = mapDriver(d);
    const seedPace = Number(
      (meanPaceDelta + stableSignedUnit(`${safeId}-${drv.driverId}-pace`) * 0.22).toFixed(3)
    );
    return {
      driverId: drv.driverId,
      fullName: drv.fullName,
      nationality: drv.nationality,
      firstSeason: firstYr,
      lastSeason: lastYr,
      races: 0,
      wins: 0,
      podiums: 0,
      points: 0,
      avgPaceDelta: seedPace,
    };
  });

  let latestCar: CarModelSpec | null = null;
  if (lastYr > 0) {
    try {
      const seasonCars = await getSeasonCarModels(lastYr);
      latestCar = seasonCars.find((c) => c.constructorId === safeId) || null;
    } catch {
      latestCar = null;
    }
  }

  const profile: ConstructorProfile = {
    constructor,
    careerStats: {
      firstSeason: firstYr,
      lastSeason: lastYr,
      seasonsActive: activeSeasons.length,
      championships,
      races: totalRaces,
      wins: totalWins,
      podiums: totalPodiums,
      poles: totalPoles,
      points: Number(totalPoints.toFixed(1)),
      meanPaceDelta,
    },
    drivers,
    seasons,
    latestCar,
  };

  writeCache(cacheKey, profile);
  return profile;
}

async function getUpcomingRaceBundle(): Promise<UpcomingRaceBundle> {
  const cacheKey = 'upcoming_race_bundle_v3';
  const cached = readCache<UpcomingRaceBundle>(cacheKey, 1000 * 60 * 60 * 4);
  if (cached) return cached;

  try {
    const overview = await getSeasonOverview(2026);
    const cars = await getSeasonCarModels(2026);
    const carByConstructor = new Map(cars.map((c) => [c.constructorId, c]));

    const nextRace =
      overview.races.find((r) => !r.completed) ||
      overview.races[overview.races.length - 1] || {
        season: 2026,
        round: 23,
        raceName: 'Abu Dhabi Grand Prix',
        circuitId: 'yas_marina',
        circuitName: 'Yas Marina Circuit',
        locality: 'Abu Dhabi',
        country: 'UAE',
        date: '2026-12-06',
        completed: false,
      };

    const circuit = getCircuitProfile(nextRace.circuitId, nextRace.raceName);

    // Determine exact active race grid from the most recent completed Grand Prix (no extra reserve drivers)
    const completedRaces = overview.races.filter((r) => r.completed);
    const latestCompleted = completedRaces[completedRaces.length - 1];
    let latestRaceEntrants: Array<{ driverId: string; constructorId: string; constructorName: string }> = [];
    if (latestCompleted) {
      try {
        const latestDetail = await getRaceDetail(2026, latestCompleted.round);
        latestRaceEntrants = latestDetail.results.map((r) => ({
          driverId: r.driver.driverId,
          constructorId: r.constructor.constructorId,
          constructorName: r.constructor.name,
        }));
      } catch {
        latestRaceEntrants = [];
      }
    }

    let gridEntries: SimDriverEntry[] = [];
    if (overview.driverStandings.length >= 10) {
      const standingByDriver = new Map(
        overview.driverStandings.map((ds) => [ds.driver.driverId, ds])
      );

      let activeRoster: Array<{
        standing: DriverStanding;
        constructorId: string;
        constructorName: string;
      }> = [];

      if (latestRaceEntrants.length >= 10) {
        // Use the exact active drivers from the most recent completed race (e.g. 22 drivers = 11 teams x 2)
        const teamCounts = new Map<string, number>();
        for (const ent of latestRaceEntrants) {
          const count = teamCounts.get(ent.constructorId) || 0;
          if (count >= 2) continue;
          const ds = standingByDriver.get(ent.driverId);
          if (!ds) continue;
          teamCounts.set(ent.constructorId, count + 1);
          activeRoster.push({
            standing: ds,
            constructorId: ent.constructorId,
            constructorName: ent.constructorName,
          });
        }
        activeRoster.sort((a, b) => a.standing.position - b.standing.position);
      } else {
        // Fallback before Round 1: strictly at most 2 active drivers per constructor
        const teamCounts = new Map<string, number>();
        for (const ds of overview.driverStandings) {
          const team = ds.constructors[ds.constructors.length - 1];
          const cId = team?.constructorId || 'ferrari';
          const cName = team?.name || 'Constructor';
          const count = teamCounts.get(cId) || 0;
          if (count >= 2) continue;
          teamCounts.set(cId, count + 1);
          activeRoster.push({ standing: ds, constructorId: cId, constructorName: cName });
        }
      }

      const totalDrv = activeRoster.length;
      const mid = (totalDrv + 1) / 2;
      gridEntries = activeRoster.map(({ standing: ds, constructorId: cId, constructorName: cName }, idx) => {
        const car = carByConstructor.get(cId);
        const rank = idx + 1;
        const driverPaceDelta = Number(Math.max(-0.55, Math.min(0.65, (rank - mid) * 0.045)).toFixed(3));
        const wetSkillDelta = Number((stableSignedUnit(`${ds.driver.driverId}-wet`) * 0.25 - 0.08).toFixed(3));
        return {
          slotId: `up_${rank}_${ds.driver.driverId}`,
          driverId: ds.driver.driverId,
          driverName: ds.driver.fullName,
          code: ds.driver.code || ds.driver.familyName.slice(0, 3).toUpperCase(),
          driverSeason: 2026,
          driverPaceDelta,
          wetSkillDelta,
          consistency: Math.round(88 + (1 - idx / Math.max(1, totalDrv)) * 9),
          constructorId: cId,
          constructorName: cName,
          carSeason: 2026,
          carModel: car?.modelName || getCarModelInfo(cId, cName, 2026).model,
          carPaceDelta: car?.paceDeltaVsMean ?? Number(((rank - mid) * 0.04).toFixed(3)),
          carReliability: car?.reliabilityPct ?? 92,
          carTyrePreservation: car?.tyrePreservation ?? 88,
          carColor: getTeamPalette(cId, cName).accent,
          gridPosition: rank,
        };
      });
    } else {
      gridEntries = SIM_PRESETS.find((p) => p.id === '2026_grid')!.entries;
    }

    const bundle: UpcomingRaceBundle = {
      season: 2026,
      race: nextRace,
      circuit,
      gridEntries,
      forecast: {
        weather: 'dry',
        trackTempC: 31,
        summary: 'Clear twilight desert conditions · 26°C ambient / 31°C track · 6% precipitation chance',
      },
      standingsTop5: overview.driverStandings.slice(0, 5),
      driverStandings: overview.driverStandings,
      constructorStandings: overview.constructorStandings,
    };
    writeCache(cacheKey, bundle);
    return bundle;
  } catch {
    const fallbackGrid = SIM_PRESETS.find((p) => p.id === '2026_grid')!.entries;
    const circuit = getCircuitProfile('yas_marina');
    return {
      season: 2026,
      race: {
        season: 2026,
        round: 23,
        raceName: 'Abu Dhabi Grand Prix',
        circuitId: 'yas_marina',
        circuitName: circuit.name,
        locality: circuit.locality,
        country: circuit.country,
        date: '2026-12-06',
        completed: false,
      },
      circuit,
      gridEntries: fallbackGrid,
      forecast: {
        weather: 'dry',
        trackTempC: 31,
        summary: 'Clear twilight conditions · 26°C ambient / 31°C track',
      },
      standingsTop5: [],
      driverStandings: [],
      constructorStandings: [],
    };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // --- F1 REST API Routes ---
  app.get('/api/f1/seasons', async (_req, res) => {
    try {
      const seasons = await getAllSeasons();
      res.json({ seasons });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load seasons' });
    }
  });

  app.get('/api/f1/season/:year', async (req, res) => {
    const year = Number(req.params.year);
    if (!Number.isInteger(year) || year < 1950 || year > 2026) {
      return res.status(400).json({ error: 'Season must be an integer between 1950 and 2026.' });
    }
    try {
      const overview = await getSeasonOverview(year);
      res.json(overview);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || `Failed to load season ${year}` });
    }
  });

  app.get('/api/f1/season/:year/race/:round', async (req, res) => {
    const year = Number(req.params.year);
    const round = Number(req.params.round);
    if (!Number.isInteger(year) || year < 1950 || year > 2026 || !Number.isInteger(round) || round < 1 || round > 30) {
      return res.status(400).json({ error: 'Invalid season or round.' });
    }
    try {
      const detail = await getRaceDetail(year, round);
      res.json(detail);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || `Failed to load race ${year} R${round}` });
    }
  });

  app.get('/api/f1/drivers', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const all = await getAllDrivers();
      const filtered = q
        ? all.filter(
            (d) =>
              d.fullName.toLowerCase().includes(q) ||
              (d.code && d.code.toLowerCase().includes(q)) ||
              (d.nationality && d.nationality.toLowerCase().includes(q)) ||
              d.driverId.toLowerCase().includes(q)
          )
        : all;
      res.json({ total: all.length, count: filtered.length, drivers: filtered });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load drivers directory' });
    }
  });

  app.get('/api/f1/driver/:driverId', async (req, res) => {
    const driverId = String(req.params.driverId || '').trim();
    if (!driverId || !/^[a-zA-Z0-9_-]{1,64}$/.test(driverId)) {
      return res.status(400).json({ error: 'Invalid driver ID.' });
    }
    try {
      const profile = await getDriverProfile(driverId);
      res.json(profile);
    } catch (err: any) {
      const status = err instanceof HttpError ? err.status : 500;
      res.status(status).json({ error: err?.message || `Failed to load driver ${driverId}` });
    }
  });

  app.get('/api/f1/constructors', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const all = await getAllConstructors();
      const filtered = q
        ? all.filter(
            (c) =>
              c.name.toLowerCase().includes(q) ||
              (c.nationality && c.nationality.toLowerCase().includes(q)) ||
              c.constructorId.toLowerCase().includes(q)
          )
        : all;
      res.json({ total: all.length, count: filtered.length, constructors: filtered });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load constructors directory' });
    }
  });

  app.get('/api/f1/constructor/:constructorId', async (req, res) => {
    const constructorId = String(req.params.constructorId || '').trim();
    if (!constructorId || !/^[a-zA-Z0-9_-]{1,64}$/.test(constructorId)) {
      return res.status(400).json({ error: 'Invalid constructor ID.' });
    }
    try {
      const profile = await getConstructorProfile(constructorId);
      res.json(profile);
    } catch (err: any) {
      const status = err instanceof HttpError ? err.status : 500;
      res.status(status).json({ error: err?.message || `Failed to load constructor ${constructorId}` });
    }
  });

  app.get('/api/f1/cars/:year', async (req, res) => {
    const year = Number(req.params.year);
    if (!Number.isInteger(year) || year < 1950 || year > 2026) {
      return res.status(400).json({ error: 'Year must be between 1950 and 2026.' });
    }
    try {
      const cars = await getSeasonCarModels(year);
      res.json({ season: year, cars });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || `Failed to load cars for ${year}` });
    }
  });

  app.get('/api/f1/upcoming', async (_req, res) => {
    try {
      const bundle = await getUpcomingRaceBundle();
      res.json(bundle);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load upcoming race data' });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // --- Vite Dev Middleware or Static Production Build ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Telemetry server listening on http://localhost:${PORT}`);
    // Non-blocking background warm-up for directories & latest season
    void getAllConstructors().catch(() => undefined);
    void getAllDrivers().catch(() => undefined);
  });
}

startServer();
