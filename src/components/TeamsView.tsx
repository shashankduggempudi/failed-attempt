import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Layers, Search } from 'lucide-react';
import type {
  CarModelSpec,
  ConstructorProfile,
  ConstructorSummary,
  TeamPalette,
} from '../types/f1';
import { f1Api } from '../lib/api';
import { formatPaceDelta } from '../lib/paceEngine';
import { CarRadarChart } from './Charts';

interface TeamsViewProps {
  selectedConstructorId: string | null;
  compareSeasonInitial: number | null;
  onSelectConstructor: (constructorId: string | null) => void;
  onSelectDriver: (driverId: string) => void;
  onTeamPaletteChange: (palette: TeamPalette) => void;
}

const FEATURED_TEAMS = [
  'ferrari',
  'mercedes',
  'red_bull',
  'mclaren',
  'williams',
  'aston_martin',
  'alpine',
  'haas',
  'audi',
  'team_lotus',
  'brabham',
  'tyrrell',
  'benetton',
  'renault',
  'brawn',
  'alfa',
];

export function TeamsView({
  selectedConstructorId,
  compareSeasonInitial,
  onSelectConstructor,
  onSelectDriver,
  onTeamPaletteChange,
}: TeamsViewProps) {
  const [mode, setMode] = useState<'directory' | 'compare'>(
    compareSeasonInitial ? 'compare' : 'directory'
  );
  const [constructors, setConstructors] = useState<ConstructorSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [query, setQuery] = useState('');

  // Team Profile state
  const [profile, setProfile] = useState<ConstructorProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [driverSearch, setDriverSearch] = useState('');

  // Same-Season Car Model Comparison state
  const [compareYear, setCompareYear] = useState<number>(compareSeasonInitial || 2026);
  const [seasonCars, setSeasonCars] = useState<CarModelSpec[]>([]);
  const [loadingCars, setLoadingCars] = useState(false);
  const [carsError, setCarsError] = useState<string | null>(null);
  const [selectedCarIds, setSelectedCarIds] = useState<string[]>([]);

  const allYears = useMemo(() => {
    const arr: number[] = [];
    for (let y = 2026; y >= 1950; y--) arr.push(y);
    return arr;
  }, []);

  useEffect(() => {
    if (compareSeasonInitial) {
      setMode('compare');
      setCompareYear(compareSeasonInitial);
    }
  }, [compareSeasonInitial]);

  useEffect(() => {
    let cancelled = false;
    f1Api
      .getAllConstructors()
      .then((res) => {
        if (!cancelled) {
          setConstructors(res.constructors);
          setLoadingList(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingList(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedConstructorId) {
      setProfile(null);
      return;
    }
    setMode('directory');
    let cancelled = false;
    setLoadingProfile(true);
    setProfileError(null);
    setDriverSearch('');

    f1Api
      .getConstructorProfile(selectedConstructorId)
      .then((data) => {
        if (!cancelled) {
          setProfile(data);
          setLoadingProfile(false);
          onTeamPaletteChange(data.constructor.color);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setProfileError(err instanceof Error ? err.message : 'Unable to load team profile.');
          setLoadingProfile(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedConstructorId, onTeamPaletteChange]);

  useEffect(() => {
    if (mode !== 'compare') return;
    let cancelled = false;
    setLoadingCars(true);
    setCarsError(null);
    f1Api
      .getSeasonCars(compareYear)
      .then((res) => {
        if (!cancelled) {
          setSeasonCars(res.cars);
          setSelectedCarIds(res.cars.slice(0, Math.min(3, res.cars.length)).map((c) => c.id));
          setLoadingCars(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSeasonCars([]);
          setSelectedCarIds([]);
          setCarsError(err instanceof Error ? err.message : 'Unable to load car telemetry models.');
          setLoadingCars(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mode, compareYear]);

  const toggleCarCompare = (id: string) => {
    setSelectedCarIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const comparedCars = useMemo(
    () => seasonCars.filter((c) => selectedCarIds.includes(c.id)),
    [seasonCars, selectedCarIds]
  );

  const filteredConstructors = useMemo(() => {
    const q = query.trim().toLowerCase();
    return constructors.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.nationality && c.nationality.toLowerCase().includes(q)) ||
        c.constructorId.toLowerCase().includes(q)
      );
    });
  }, [constructors, query]);

  const filteredTeamDrivers = useMemo(() => {
    if (!profile) return [];
    const q = driverSearch.trim().toLowerCase();
    if (!q) return profile.drivers;
    return profile.drivers.filter(
      (d) =>
        d.fullName.toLowerCase().includes(q) ||
        (d.nationality && d.nationality.toLowerCase().includes(q))
    );
  }, [profile, driverSearch]);

  // --- Team Profile View ---
  if (selectedConstructorId && mode === 'directory') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectConstructor(null)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            All Constructors ({constructors.length || 214})
          </button>

          {profile && profile.careerStats.lastSeason > 0 && (
            <button
              type="button"
              onClick={() => {
                setCompareYear(profile.careerStats.lastSeason);
                onSelectConstructor(null);
                setMode('compare');
              }}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md text-xs font-medium bg-[var(--team-accent)] text-[var(--team-accent-fg)] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              Compare {profile.careerStats.lastSeason} Car Models
            </button>
          )}
        </div>

        {loadingProfile ? (
          <div className="space-y-4">
            <div className="h-28 rounded-lg bg-surface border border-line animate-pulse" />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-24 rounded-lg bg-surface border border-line animate-pulse" />
              ))}
            </div>
          </div>
        ) : profileError ? (
          <div className="p-6 rounded-lg bg-surface border border-line text-sm text-rose-500">
            {profileError}
          </div>
        ) : profile ? (
          <>
            {/* Constructor Header */}
            <div className="p-6 rounded-lg bg-surface border border-line flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 text-xs text-muted font-mono">
                  <span
                    className="w-3 h-3 rounded-xs shrink-0"
                    style={{ backgroundColor: profile.constructor.color.accent }}
                  />
                  <span>{profile.constructor.nationality || 'International'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {profile.careerStats.firstSeason > 0
                      ? profile.careerStats.firstSeason === profile.careerStats.lastSeason
                        ? `Active ${profile.careerStats.firstSeason}`
                        : `Active ${profile.careerStats.firstSeason}–${profile.careerStats.lastSeason}`
                      : 'Active'}{' '}
                    ({profile.careerStats.seasonsActive}{' '}
                    {profile.careerStats.seasonsActive === 1 ? 'season' : 'seasons'})
                  </span>
                </div>
                <h1 className="text-3xl font-semibold tracking-tight text-ink mt-1.5">
                  {profile.constructor.name}
                </h1>
                {profile.latestCar && (
                  <p className="text-xs text-muted mt-1.5">
                    Latest Chassis: <span className="text-ink font-medium">{profile.latestCar.modelName}</span>{' '}
                    ({profile.latestCar.engineSupplier})
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-6 lg:border-l lg:border-line lg:pl-6">
                <div>
                  <div className="text-xs text-muted">Historical Pace vs Mean</div>
                  <div
                    className={`text-3xl font-mono font-bold tabular-nums mt-0.5 ${
                      profile.careerStats.meanPaceDelta <= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatPaceDelta(profile.careerStats.meanPaceDelta)}
                  </div>
                  <div className="text-xs text-subtle mt-0.5">Average across active seasons</div>
                </div>
                <div>
                  <div className="text-xs text-muted">Total Drivers</div>
                  <div className="text-2xl font-mono font-semibold tabular-nums text-ink mt-1">
                    {profile.drivers.length}
                  </div>
                  <div className="text-xs text-subtle mt-0.5">Raced for this constructor</div>
                </div>
              </div>
            </div>

            {/* Constructor Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Constructors Titles', val: profile.careerStats.championships },
                { label: 'Grands Prix', val: profile.careerStats.races },
                { label: 'Race Wins', val: profile.careerStats.wins },
                { label: 'Podiums', val: profile.careerStats.podiums },
                { label: 'Pole Positions', val: profile.careerStats.poles },
                { label: 'Total Points', val: profile.careerStats.points },
              ].map((stat) => (
                <div key={stat.label} className="p-3.5 rounded-lg bg-surface border border-line">
                  <div className="text-xs text-muted">{stat.label}</div>
                  <div className="text-xl font-mono font-semibold tabular-nums text-ink mt-1">
                    {stat.val}
                  </div>
                </div>
              ))}
            </div>

            {/* Drivers Roster + Season History Split */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Complete Drivers List */}
              <div className="rounded-lg bg-surface border border-line overflow-hidden flex flex-col">
                <div className="p-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-ink">
                      Drivers Who Raced for {profile.constructor.name} ({profile.drivers.length})
                    </h2>
                    <p className="text-xs text-muted">Click any driver to inspect their full profile</p>
                  </div>
                  <input
                    type="search"
                    value={driverSearch}
                    onChange={(e) => setDriverSearch(e.target.value)}
                    placeholder="Filter team drivers…"
                    aria-label="Filter drivers for this team"
                    className="h-8 px-2.5 rounded-md bg-elevated border border-line text-xs text-ink placeholder:text-subtle focus:outline-none focus:border-accent"
                  />
                </div>
                <div className="max-h-[460px] overflow-y-auto divide-y divide-line">
                  {filteredTeamDrivers.map((d) => (
                    <button
                      key={d.driverId}
                      type="button"
                      onClick={() => onSelectDriver(d.driverId)}
                      className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-elevated/60 transition-colors text-left cursor-pointer"
                    >
                      <div>
                        <div className="text-sm font-medium text-ink">{d.fullName}</div>
                        <div className="text-xs text-muted">{d.nationality || '—'}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span
                          className={`text-xs font-mono tabular-nums ${
                            d.avgPaceDelta <= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatPaceDelta(d.avgPaceDelta)}
                        </span>
                        <ChevronRight className="w-4 h-4 text-subtle" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Season-by-Season Chassis & Performance */}
              <div className="rounded-lg bg-surface border border-line overflow-hidden flex flex-col">
                <div className="p-4 border-b border-line">
                  <h2 className="text-base font-semibold text-ink">
                    Season & Chassis History ({profile.seasons.length})
                  </h2>
                  <p className="text-xs text-muted">
                    Select any season’s Compare button to benchmark its car against rivals
                  </p>
                </div>
                <div className="max-h-[460px] overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-line text-muted font-mono sticky top-0 bg-surface">
                        <th className="py-2.5 px-3 text-left font-medium">Year</th>
                        <th className="py-2.5 px-3 text-left font-medium">Car Model</th>
                        <th className="py-2.5 px-2 text-right font-medium">WCC</th>
                        <th className="py-2.5 px-2 text-right font-medium">Wins</th>
                        <th className="py-2.5 px-2 text-right font-medium">Pts</th>
                        <th className="py-2.5 px-3 text-right font-medium">Compare</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {profile.seasons.map((s) => (
                        <tr key={s.season} className="hover:bg-elevated/50">
                          <td className="py-2.5 px-3 font-mono font-semibold text-ink">{s.season}</td>
                          <td className="py-2.5 px-3 text-ink">{s.carModel}</td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-ink">
                            {s.championshipPos ? `P${s.championshipPos}` : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-muted">
                            {s.wins}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-muted">
                            {s.points}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setCompareYear(s.season);
                                onSelectConstructor(null);
                                setMode('compare');
                              }}
                              className="text-accent hover:underline font-medium cursor-pointer"
                            >
                              {s.season} Grid
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Mode Switch (Teams Directory vs Same-Season Car Comparison) */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-line">
        <div>
          <p className="text-xs text-muted font-mono">
            Constructors & Chassis Engineering · 1950–2026
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink mt-1">
            {mode === 'compare'
              ? `${compareYear} Car Model Comparison`
              : 'Formula 1 Teams & Constructors'}
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-elevated rounded-lg self-start md:self-auto">
          <button
            type="button"
            onClick={() => setMode('directory')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'directory' ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
            }`}
          >
            Team Profiles ({constructors.length || 214})
          </button>
          <button
            type="button"
            onClick={() => setMode('compare')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'compare' ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
            }`}
          >
            Compare Season Cars
          </button>
        </div>
      </div>

      {mode === 'compare' ? (
        <div className="space-y-6">
          {/* Season Picker + Car Multi-Selector */}
          <div className="p-5 rounded-lg bg-surface border border-line space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Select Season & Up to 4 Competing Chassis
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Compare telemetry-derived pace, sector strengths, aero efficiency, top speed, and reliability within the exact same season.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="compare-year" className="text-xs text-muted">
                  Season
                </label>
                <select
                  id="compare-year"
                  aria-label="Select Season for Car Comparison"
                  value={compareYear}
                  onChange={(e) => setCompareYear(Number(e.target.value))}
                  className="h-9 px-3 rounded-md bg-elevated border border-line text-sm font-mono font-medium text-ink focus:outline-none focus:border-accent"
                >
                  {allYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loadingCars ? (
              <div className="py-6 text-center text-sm text-muted">
                Computing {compareYear} chassis telemetry models…
              </div>
            ) : carsError ? (
              <div className="py-6 text-center text-sm text-rose-500">
                {carsError}
              </div>
            ) : seasonCars.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted">
                No constructor chassis records available for {compareYear}.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {seasonCars.map((car) => {
                  const active = selectedCarIds.includes(car.id);
                  return (
                    <button
                      key={car.id}
                      type="button"
                      onClick={() => toggleCarCompare(car.id)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-elevated text-ink border-line-strong'
                          : 'bg-surface text-muted border-line hover:text-ink'
                      }`}
                      style={
                        active
                          ? {
                              borderColor: car.color.accent,
                            }
                          : undefined
                      }
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: car.color.accent }}
                      />
                      <span>{car.modelName}</span>
                      <span className="font-mono text-[11px] text-subtle">
                        P{car.championshipRank}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!loadingCars && comparedCars.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Radar Chart */}
              <div className="lg:col-span-5 p-5 rounded-lg bg-surface border border-line">
                <h3 className="text-sm font-semibold text-ink mb-1">
                  Telemetry Profile Overlay
                </h3>
                <p className="text-xs text-muted mb-4">
                  Normalized 0–100 ratings across sectors, aero, tyre life, and reliability
                </p>
                <CarRadarChart cars={comparedCars} />
              </div>

              {/* Tabular Car Spec Comparison Matrix */}
              <div className="lg:col-span-7 rounded-lg bg-surface border border-line overflow-hidden">
                <div className="px-5 py-4 border-b border-line">
                  <h3 className="text-sm font-semibold text-ink">
                    Head-to-Head Engineering & Pace Matrix ({compareYear})
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-line font-mono text-muted">
                        <th className="py-3 px-4 text-left font-medium">Metric</th>
                        {comparedCars.map((car) => (
                          <th key={car.id} className="py-3 px-3 text-right font-semibold text-ink">
                            <button
                              type="button"
                              onClick={() => onSelectConstructor(car.constructorId)}
                              className="inline-flex items-center gap-1.5 hover:underline cursor-pointer"
                            >
                              <span
                                className="w-2 h-2 rounded-xs shrink-0"
                                style={{ backgroundColor: car.color.accent }}
                              />
                              {car.modelName}
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line font-mono tabular-nums">
                      <tr>
                        <td className="py-2.5 px-4 font-sans text-muted">Power Unit</td>
                        {comparedCars.map((c) => (
                          <td key={c.id} className="py-2.5 px-3 text-right font-sans text-ink">
                            {c.engineSupplier}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans text-muted">WCC Rank / Points</td>
                        {comparedCars.map((c) => (
                          <td key={c.id} className="py-2.5 px-3 text-right text-ink font-semibold">
                            P{c.championshipRank} · {c.seasonPoints} pts
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans text-muted">Season Wins / Podiums</td>
                        {comparedCars.map((c) => (
                          <td key={c.id} className="py-2.5 px-3 text-right text-ink">
                            {c.seasonWins}W / {c.seasonPodiums}P
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans text-muted">Pace Delta vs Mean</td>
                        {comparedCars.map((c) => (
                          <td
                            key={c.id}
                            className={`py-2.5 px-3 text-right font-semibold ${
                              c.paceDeltaVsMean <= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatPaceDelta(c.paceDeltaVsMean)}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans text-muted">Qualifying Pace Delta</td>
                        {comparedCars.map((c) => (
                          <td key={c.id} className="py-2.5 px-3 text-right text-muted">
                            {formatPaceDelta(c.qualiPaceDelta)}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans text-muted">Race Pace Delta</td>
                        {comparedCars.map((c) => (
                          <td key={c.id} className="py-2.5 px-3 text-right text-muted">
                            {formatPaceDelta(c.racePaceDelta)}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans text-muted">Top Speed Trap</td>
                        {comparedCars.map((c) => (
                          <td key={c.id} className="py-2.5 px-3 text-right text-ink">
                            {c.topSpeedKph.toFixed(1)} km/h
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans text-muted">Sector 1 / 2 / 3 Ratings</td>
                        {comparedCars.map((c) => (
                          <td key={c.id} className="py-2.5 px-3 text-right text-ink">
                            {c.sector1Score} / {c.sector2Score} / {c.sector3Score}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans text-muted">Aero Efficiency</td>
                        {comparedCars.map((c) => (
                          <td key={c.id} className="py-2.5 px-3 text-right text-ink">
                            {c.aeroEfficiency}/100
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans text-muted">Tyre Preservation</td>
                        {comparedCars.map((c) => (
                          <td key={c.id} className="py-2.5 px-3 text-right text-ink">
                            {c.tyrePreservation}/100
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans text-muted">Reliability Rate</td>
                        {comparedCars.map((c) => (
                          <td key={c.id} className="py-2.5 px-3 text-right text-ink">
                            {c.reliabilityPct}%
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Constructor Directory */
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search constructors by name or nation…"
                aria-label="Search Formula 1 constructors"
                className="w-full h-10 pl-9 pr-3 rounded-md bg-surface border border-line text-sm text-ink placeholder:text-subtle focus:outline-none focus:border-accent"
              />
            </div>
            <p className="text-xs text-muted">
              Opening a constructor applies its official team color scheme across the interface.
            </p>
          </div>

          {/* Iconic & Current Constructors Spotlight */}
          {!query && (
            <div>
              <div className="text-xs font-medium text-muted mb-2.5">
                Current Grid & Historic Constructors
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-3">
                {FEATURED_TEAMS.map((id) => {
                  const found = constructors.find((c) => c.constructorId === id);
                  if (!found) return null;
                  return (
                    <button
                      key={found.constructorId}
                      type="button"
                      onClick={() => onSelectConstructor(found.constructorId)}
                      className="p-3.5 rounded-lg bg-surface border border-line hover:border-line-strong transition-colors text-left flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: found.color.accent }}
                          />
                          <span className="font-medium text-sm text-ink truncate">
                            {found.name}
                          </span>
                        </div>
                        <div className="text-xs text-muted mt-0.5 pl-4.5">
                          {found.nationality || '—'}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-subtle shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Full Constructors Directory */}
          {loadingList ? (
            <div className="p-10 rounded-lg bg-surface border border-line text-center text-sm text-muted">
              Loading all Formula 1 constructors…
            </div>
          ) : (
            <div className="rounded-lg bg-surface border border-line overflow-hidden">
              <div className="px-4 py-2.5 border-b border-line text-xs text-muted font-mono">
                {filteredConstructors.length} constructors in archive
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-line">
                {filteredConstructors.map((c) => (
                  <button
                    key={c.constructorId}
                    type="button"
                    onClick={() => onSelectConstructor(c.constructorId)}
                    className="flex items-center justify-between gap-3 p-3.5 bg-surface hover:bg-elevated/70 transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: c.color.accent }}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-ink truncate">{c.name}</div>
                        <div className="text-xs text-muted truncate">{c.nationality || '—'}</div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-subtle shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
