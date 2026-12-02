import type {
  CarModelSpec,
  ConstructorProfile,
  ConstructorSummary,
  DriverProfile,
  DriverSummary,
  RaceDetail,
  SeasonOverview,
  UpcomingRaceBundle,
} from '../types/f1';

const clientCache = new Map<string, unknown>();
const inflightRequests = new Map<string, Promise<unknown>>();

async function fetchJson<T>(url: string): Promise<T> {
  if (clientCache.has(url)) {
    return clientCache.get(url) as T;
  }
  const existing = inflightRequests.get(url);
  if (existing) {
    return existing as Promise<T>;
  }

  const req = (async () => {
    const resp = await fetch(url);
    if (!resp.ok) {
      const body = await resp.json().catch(() => ({}));
      throw new Error(body.error || `Request failed (${resp.status})`);
    }
    const data = (await resp.json()) as T;
    clientCache.set(url, data);
    return data;
  })().finally(() => {
    inflightRequests.delete(url);
  });

  inflightRequests.set(url, req);
  return req;
}

export const f1Api = {
  getSeasons: () => fetchJson<{ seasons: number[] }>('/api/f1/seasons'),
  getSeasonOverview: (year: number) => fetchJson<SeasonOverview>(`/api/f1/season/${year}`),
  getRaceDetail: (year: number, round: number) =>
    fetchJson<RaceDetail>(`/api/f1/season/${year}/race/${round}`),
  getAllDrivers: () =>
    fetchJson<{ total: number; count: number; drivers: DriverSummary[] }>('/api/f1/drivers'),
  getDriverProfile: (driverId: string) =>
    fetchJson<DriverProfile>(`/api/f1/driver/${encodeURIComponent(driverId)}`),
  getAllConstructors: () =>
    fetchJson<{ total: number; count: number; constructors: ConstructorSummary[] }>(
      '/api/f1/constructors'
    ),
  getConstructorProfile: (constructorId: string) =>
    fetchJson<ConstructorProfile>(`/api/f1/constructor/${encodeURIComponent(constructorId)}`),
  getSeasonCars: (year: number) =>
    fetchJson<{ season: number; cars: CarModelSpec[] }>(`/api/f1/cars/${year}`),
  getUpcomingRace: () => fetchJson<UpcomingRaceBundle>('/api/f1/upcoming'),
};
