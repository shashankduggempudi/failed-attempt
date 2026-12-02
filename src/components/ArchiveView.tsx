import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Flag, Gauge, Trophy } from 'lucide-react';
import type { RaceDetail, SeasonOverview } from '../types/f1';
import { f1Api } from '../lib/api';
import { formatLapTime, formatPaceDelta } from '../lib/paceEngine';
import { PaceDeltaBarChart } from './Charts';

interface ArchiveViewProps {
  onSelectDriver: (driverId: string) => void;
  onSelectConstructor: (constructorId: string) => void;
  onCompareSeasonCars: (season: number) => void;
}

const DECADES = [2020, 2010, 2000, 1990, 1980, 1970, 1960, 1950];

export function ArchiveView({
  onSelectDriver,
  onSelectConstructor,
  onCompareSeasonCars,
}: ArchiveViewProps) {
  const [seasons, setSeasons] = useState<number[]>(() => {
    const arr: number[] = [];
    for (let y = 2026; y >= 1950; y--) arr.push(y);
    return arr;
  });
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [overview, setOverview] = useState<SeasonOverview | null>(null);
  const [loadingSeason, setLoadingSeason] = useState<boolean>(true);
  const [seasonError, setSeasonError] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<'races' | 'drivers' | 'constructors'>('races');

  const [selectedRound, setSelectedRound] = useState<number | null>(null);
  const [raceDetail, setRaceDetail] = useState<RaceDetail | null>(null);
  const [loadingRace, setLoadingRace] = useState<boolean>(false);
  const [raceError, setRaceError] = useState<string | null>(null);
  const [raceSubTab, setRaceSubTab] = useState<'classification' | 'qualifying' | 'telemetry'>(
    'classification'
  );

  useEffect(() => {
    let cancelled = false;
    f1Api
      .getSeasons()
      .then((res) => {
        if (!cancelled && res.seasons.length > 0) setSeasons(res.seasons);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingSeason(true);
    setSeasonError(null);
    setSelectedRound(null);
    setRaceDetail(null);
    setRaceError(null);

    f1Api
      .getSeasonOverview(selectedYear)
      .then((data) => {
        if (!cancelled) {
          setOverview(data);
          setLoadingSeason(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSeasonError(err instanceof Error ? err.message : 'Unable to load season archive.');
          setLoadingSeason(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedYear]);

  useEffect(() => {
    if (selectedRound === null) {
      setRaceDetail(null);
      setRaceError(null);
      setLoadingRace(false);
      return;
    }
    let cancelled = false;
    setLoadingRace(true);
    setRaceDetail(null);
    setRaceError(null);
    f1Api
      .getRaceDetail(selectedYear, selectedRound)
      .then((detail) => {
        if (!cancelled) {
          setRaceDetail(detail);
          setLoadingRace(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRaceError(err instanceof Error ? err.message : 'Unable to load race detail.');
          setLoadingRace(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedYear, selectedRound]);

  const handleOpenRace = (round: number) => {
    setRaceSubTab('classification');
    setSelectedRound(round);
  };

  const completedRacesCount = useMemo(
    () => (overview ? overview.races.filter((r) => r.completed).length : 0),
    [overview]
  );

  const topDriver = overview?.driverStandings[0];
  const topConstructor = overview?.constructorStandings[0];

  return (
    <div className="space-y-6">
      {/* Top Season Control Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-line">
        <div>
          <p className="text-xs text-muted font-mono">
            Formula 1 Championship Archive · 1950–2026
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink mt-1">
            {selectedYear} Formula 1 World Championship
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <label htmlFor="season-select" className="text-xs font-medium text-muted whitespace-nowrap">
              Season
            </label>
            <select
              id="season-select"
              aria-label="Select Championship Season"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="h-9 px-3 rounded-md bg-surface border border-line text-sm font-mono font-medium text-ink focus:outline-none focus:border-accent"
            >
              {seasons.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => onCompareSeasonCars(selectedYear)}
            className="h-9 px-3.5 rounded-md border border-line bg-surface hover:bg-elevated text-xs font-medium text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Compare {selectedYear} Cars
          </button>
        </div>
      </div>

      {/* Decade Quick-Jump Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <span className="text-xs text-subtle mr-1 whitespace-nowrap">Decades</span>
        {DECADES.map((dec) => {
          const isCurrent = selectedYear >= dec && selectedYear < dec + 10;
          const jumpYear = dec === 2020 ? 2026 : dec;
          return (
            <button
              key={dec}
              type="button"
              onClick={() => setSelectedYear(jumpYear)}
              className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isCurrent
                  ? 'bg-[var(--team-accent)] text-[var(--team-accent-fg)] font-semibold'
                  : 'bg-surface border border-line text-muted hover:text-ink'
              }`}
            >
              {dec}s
            </button>
          );
        })}
      </div>

      {/* Loading / Error states */}
      {loadingSeason ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-lg bg-surface border border-line animate-pulse" />
          ))}
        </div>
      ) : seasonError ? (
        <div className="p-6 rounded-lg bg-surface border border-line text-sm text-rose-500">
          {seasonError}
        </div>
      ) : overview ? (
        <>
          {/* 4-Column Season Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-lg bg-surface border border-line">
              <div className="text-xs text-muted">
                {completedRacesCount < overview.races.length
                  ? 'Championship Leader'
                  : 'World Drivers’ Champion'}
              </div>
              {topDriver ? (
                <button
                  type="button"
                  onClick={() => onSelectDriver(topDriver.driver.driverId)}
                  className="mt-1.5 text-left group cursor-pointer"
                >
                  <div className="text-lg font-display font-semibold text-ink group-hover:text-accent transition-colors">
                    {topDriver.driver.fullName}
                  </div>
                  <div className="text-xs text-muted font-mono tabular-nums mt-0.5">
                    {topDriver.points} pts · {topDriver.wins} wins ·{' '}
                    {topDriver.constructors[topDriver.constructors.length - 1]?.name || '—'}
                  </div>
                </button>
              ) : (
                <div className="mt-1.5 text-lg font-semibold text-subtle">No standings</div>
              )}
            </div>

            <div className="p-4 rounded-lg bg-surface border border-line">
              <div className="text-xs text-muted">
                {selectedYear < 1958
                  ? 'Leading Constructor (Pre-WCC)'
                  : completedRacesCount < overview.races.length
                    ? 'Constructors’ Leader'
                    : 'Constructors’ Champion'}
              </div>
              {topConstructor ? (
                <button
                  type="button"
                  onClick={() => onSelectConstructor(topConstructor.constructor.constructorId)}
                  className="mt-1.5 text-left group cursor-pointer"
                >
                  <div className="text-lg font-display font-semibold text-ink group-hover:text-accent transition-colors">
                    {topConstructor.constructor.name}
                  </div>
                  <div className="text-xs text-muted font-mono tabular-nums mt-0.5">
                    {topConstructor.points} pts · {topConstructor.wins} wins
                  </div>
                </button>
              ) : (
                <div className="mt-1.5 text-lg font-semibold text-subtle">—</div>
              )}
            </div>

            <div className="p-4 rounded-lg bg-surface border border-line">
              <div className="text-xs text-muted">Season Grands Prix</div>
              <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-ink">
                {overview.races.length}
              </div>
              <div className="text-xs text-muted font-mono tabular-nums mt-0.5">
                {completedRacesCount} completed · {overview.races.length - completedRacesCount} scheduled
              </div>
            </div>

            <div className="p-4 rounded-lg bg-surface border border-line">
              <div className="text-xs text-muted">Classified Entrants</div>
              <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-ink">
                {overview.driverStandings.length}
              </div>
              <div className="text-xs text-muted font-mono tabular-nums mt-0.5">
                Drivers across {overview.constructorStandings.length} constructors
              </div>
            </div>
          </div>

          {/* Either Race Detail Drilldown OR Main Season Tabs */}
          {selectedRound !== null ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRound(null);
                    setRaceDetail(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to {selectedYear} Calendar
                </button>

                {raceDetail && (
                  <div className="flex items-center gap-1 p-1 bg-elevated rounded-lg">
                    {(
                      [
                        ['classification', 'Race Classification'],
                        ['qualifying', 'Qualifying'],
                        ['telemetry', 'Session & Sector Telemetry'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setRaceSubTab(id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          raceSubTab === id
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-muted hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {loadingRace ? (
                <div className="p-10 rounded-lg bg-surface border border-line text-center text-sm text-muted">
                  Loading official race classification and telemetry data…
                </div>
              ) : raceDetail ? (
                <div className="space-y-5">
                  <div className="p-5 rounded-lg bg-surface border border-line flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-muted font-mono">
                        Round {raceDetail.round} · {raceDetail.date} · {raceDetail.circuitName} ({raceDetail.locality}, {raceDetail.country})
                      </div>
                      <h2 className="text-xl font-semibold text-ink mt-1">
                        {raceDetail.season} {raceDetail.raceName}
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-6 text-xs font-mono tabular-nums">
                      <div>
                        <div className="text-subtle">Field Mean Lap</div>
                        <div className="text-sm font-semibold text-ink">
                          {formatLapTime(raceDetail.meanLapTimeSec)}
                        </div>
                      </div>
                      <div>
                        <div className="text-subtle">Mean Avg Speed</div>
                        <div className="text-sm font-semibold text-ink">
                          {raceDetail.meanSpeedKph.toFixed(1)} km/h
                        </div>
                      </div>
                      <div>
                        <div className="text-subtle">Conditions</div>
                        <div className="text-sm font-semibold text-ink">
                          {raceDetail.weatherSummary.condition} · {raceDetail.weatherSummary.trackTempC}°C
                        </div>
                      </div>
                    </div>
                  </div>

                  {raceSubTab === 'classification' && (
                    <div className="rounded-lg bg-surface border border-line overflow-hidden">
                      {raceDetail.results.length === 0 ? (
                        <div className="p-8 text-center text-sm text-muted">
                          Race classification is not yet published for this round.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-line text-xs text-muted font-mono">
                                <th className="py-3 px-4 text-left font-medium">Pos</th>
                                <th className="py-3 px-4 text-left font-medium">Driver</th>
                                <th className="py-3 px-4 text-left font-medium">Constructor</th>
                                <th className="py-3 px-3 text-right font-medium">Grid</th>
                                <th className="py-3 px-3 text-right font-medium">Laps</th>
                                <th className="py-3 px-4 text-left font-medium">Time / Status</th>
                                <th className="py-3 px-4 text-right font-medium">Fastest Lap</th>
                                <th className="py-3 px-4 text-right font-medium">Pace vs Mean</th>
                                <th className="py-3 px-4 text-right font-medium">Pts</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                              {raceDetail.results.map((r) => (
                                <tr
                                  key={`${r.driver.driverId}-${r.positionText}`}
                                  className="hover:bg-elevated/50 transition-colors"
                                >
                                  <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-ink">
                                    {r.positionText}
                                  </td>
                                  <td className="py-2.5 px-4">
                                    <button
                                      type="button"
                                      onClick={() => onSelectDriver(r.driver.driverId)}
                                      className="font-medium text-ink hover:text-accent transition-colors text-left cursor-pointer"
                                    >
                                      {r.driver.fullName}
                                    </button>
                                  </td>
                                  <td className="py-2.5 px-4">
                                    <button
                                      type="button"
                                      onClick={() => onSelectConstructor(r.constructor.constructorId)}
                                      className="inline-flex items-center gap-2 text-muted hover:text-ink transition-colors cursor-pointer"
                                    >
                                      <span
                                        className="w-2 h-2 rounded-xs shrink-0"
                                        style={{ backgroundColor: r.constructor.color.accent }}
                                      />
                                      {r.constructor.name}
                                    </button>
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                                    {r.grid || 'PL'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                                    {r.laps}
                                  </td>
                                  <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-muted">
                                    {r.timeText || r.status}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-muted">
                                    {r.fastestLapTime || '—'}
                                  </td>
                                  <td
                                    className={`py-2.5 px-4 text-right font-mono tabular-nums text-xs font-medium ${
                                      r.paceDeltaVsMean <= 0
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    {formatPaceDelta(r.paceDeltaVsMean)}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-ink">
                                    {r.points > 0 ? r.points : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {raceSubTab === 'qualifying' && (
                    <div className="rounded-lg bg-surface border border-line overflow-hidden">
                      {raceDetail.qualifying.length === 0 ? (
                        <div className="p-8 text-center text-sm text-muted">
                          Detailed Q1/Q2/Q3 split times were introduced in the modern era. Starting grid positions for {raceDetail.season} are listed in Race Classification and reflected in Session Telemetry.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-line text-xs text-muted font-mono">
                                <th className="py-3 px-4 text-left font-medium">Pos</th>
                                <th className="py-3 px-4 text-left font-medium">Driver</th>
                                <th className="py-3 px-4 text-left font-medium">Constructor</th>
                                <th className="py-3 px-4 text-right font-medium">Q1</th>
                                <th className="py-3 px-4 text-right font-medium">Q2</th>
                                <th className="py-3 px-4 text-right font-medium">Q3</th>
                                <th className="py-3 px-4 text-right font-medium">Delta to Mean</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                              {raceDetail.qualifying.map((q) => (
                                <tr key={q.driver.driverId} className="hover:bg-elevated/50">
                                  <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-ink">
                                    {q.position}
                                  </td>
                                  <td className="py-2.5 px-4">
                                    <button
                                      type="button"
                                      onClick={() => onSelectDriver(q.driver.driverId)}
                                      className="font-medium text-ink hover:text-accent cursor-pointer"
                                    >
                                      {q.driver.fullName}
                                    </button>
                                  </td>
                                  <td className="py-2.5 px-4 text-muted">{q.constructor.name}</td>
                                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-muted">
                                    {q.q1 || '—'}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-muted">
                                    {q.q2 || '—'}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs font-medium text-ink">
                                    {q.q3 || '—'}
                                  </td>
                                  <td
                                    className={`py-2.5 px-4 text-right font-mono tabular-nums text-xs font-medium ${
                                      (q.deltaToMean ?? 0) <= 0
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    {q.deltaToMean !== undefined ? formatPaceDelta(q.deltaToMean) : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {raceSubTab === 'telemetry' && (
                    <div className="space-y-5">
                      <div className="p-5 rounded-lg bg-surface border border-line">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                          <div>
                            <h3 className="text-base font-semibold text-ink">
                              Driver Pace Delta Relative to Field Mean
                            </h3>
                            <p className="text-xs text-muted mt-0.5">
                              Aggregated from official Testing, Free Practice, Qualifying, and Race telemetry ({raceDetail.telemetrySource === 'openf1' ? 'OpenF1 sector feed + official classification' : 'official session lap & gap model'}).
                            </p>
                          </div>
                        </div>
                        <PaceDeltaBarChart
                          rows={raceDetail.telemetry.map((t) => ({
                            id: t.driverId,
                            label: t.driverName,
                            constructorId: t.constructorId,
                            delta: t.overallDelta,
                          }))}
                          maxItems={20}
                        />
                      </div>

                      <div className="rounded-lg bg-surface border border-line overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-line text-muted font-mono">
                                <th className="py-3 px-3 text-left font-medium">Driver</th>
                                <th className="py-3 px-3 text-right font-medium">Overall</th>
                                <th className="py-3 px-3 text-right font-medium">Testing</th>
                                <th className="py-3 px-3 text-right font-medium">FP</th>
                                <th className="py-3 px-3 text-right font-medium">Quali</th>
                                <th className="py-3 px-3 text-right font-medium">Race</th>
                                <th className="py-3 px-3 text-right font-medium">S1</th>
                                <th className="py-3 px-3 text-right font-medium">S2</th>
                                <th className="py-3 px-3 text-right font-medium">S3</th>
                                <th className="py-3 px-3 text-right font-medium">Avg km/h</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line font-mono tabular-nums">
                              {raceDetail.telemetry.map((t) => (
                                <tr key={t.driverId} className="hover:bg-elevated/50">
                                  <td className="py-2.5 px-3 font-sans">
                                    <button
                                      type="button"
                                      onClick={() => onSelectDriver(t.driverId)}
                                      className="font-medium text-ink hover:text-accent cursor-pointer"
                                    >
                                      {t.driverName}
                                    </button>
                                  </td>
                                  <td
                                    className={`py-2.5 px-3 text-right font-semibold ${
                                      t.overallDelta <= 0
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    {formatPaceDelta(t.overallDelta)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right text-muted">{formatPaceDelta(t.testingDelta)}</td>
                                  <td className="py-2.5 px-3 text-right text-muted">{formatPaceDelta(t.fpDelta)}</td>
                                  <td className="py-2.5 px-3 text-right text-muted">{formatPaceDelta(t.qualiDelta)}</td>
                                  <td className="py-2.5 px-3 text-right text-muted">{formatPaceDelta(t.raceDelta)}</td>
                                  <td className="py-2.5 px-3 text-right text-muted">{formatPaceDelta(t.sector1Delta)}</td>
                                  <td className="py-2.5 px-3 text-right text-muted">{formatPaceDelta(t.sector2Delta)}</td>
                                  <td className="py-2.5 px-3 text-right text-muted">{formatPaceDelta(t.sector3Delta)}</td>
                                  <td className="py-2.5 px-3 text-right text-ink">{t.avgSpeedKph.toFixed(1)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : raceError ? (
                <div className="p-8 rounded-lg bg-surface border border-line text-center text-sm text-rose-500">
                  {raceError}
                </div>
              ) : (
                <div className="p-8 rounded-lg bg-surface border border-line text-center text-sm text-muted">
                  Race detail unavailable for this round.
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Sub-Navigation Tabs */}
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-1 p-1 bg-elevated rounded-lg">
                  <button
                    type="button"
                    onClick={() => setSubTab('races')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      subTab === 'races' ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Races ({overview.races.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('drivers')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      subTab === 'drivers' ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
                    }`}
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    Driver Standings
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('constructors')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      subTab === 'constructors' ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
                    }`}
                  >
                    <Gauge className="w-3.5 h-3.5" />
                    Constructor Standings
                  </button>
                </div>

                <p className="text-xs text-muted">
                  Select any race to inspect official classification, qualifying, and telemetry splits.
                </p>
              </div>

              {subTab === 'races' && (
                <div className="rounded-lg bg-surface border border-line overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-line text-xs text-muted font-mono">
                          <th className="py-3 px-4 text-left font-medium">Rd</th>
                          <th className="py-3 px-4 text-left font-medium">Grand Prix</th>
                          <th className="py-3 px-4 text-left font-medium">Circuit</th>
                          <th className="py-3 px-4 text-left font-medium">Date</th>
                          <th className="py-3 px-4 text-left font-medium">Race Winner</th>
                          <th className="py-3 px-4 text-left font-medium">Constructor</th>
                          <th className="py-3 px-4 text-right font-medium">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {overview.races.map((race) => (
                          <tr
                            key={race.round}
                            className="hover:bg-elevated/50 transition-colors"
                          >
                            <td className="py-2.5 px-4 font-mono tabular-nums text-muted">
                              {String(race.round).padStart(2, '0')}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-ink">
                              <button
                                type="button"
                                onClick={() => handleOpenRace(race.round)}
                                className="hover:text-accent transition-colors text-left cursor-pointer"
                              >
                                {race.raceName}
                              </button>
                            </td>
                            <td className="py-2.5 px-4 text-muted text-xs">
                              {race.circuitName} · {race.country}
                            </td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-muted">
                              {race.date}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-ink">
                              {race.winner || (
                                <span className="text-xs text-subtle font-normal">Scheduled</span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-muted">
                              {race.winnerConstructorName || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleOpenRace(race.round)}
                                aria-label={`Inspect ${race.raceName}`}
                                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline whitespace-nowrap cursor-pointer"
                              >
                                {race.completed ? 'Results' : 'Preview'}
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {subTab === 'drivers' && (
                <div className="rounded-lg bg-surface border border-line overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-line text-xs text-muted font-mono">
                          <th className="py-3 px-4 text-left font-medium">Pos</th>
                          <th className="py-3 px-4 text-left font-medium">Driver</th>
                          <th className="py-3 px-4 text-left font-medium">Nationality</th>
                          <th className="py-3 px-4 text-left font-medium">Constructor</th>
                          <th className="py-3 px-4 text-right font-medium">Wins</th>
                          <th className="py-3 px-4 text-right font-medium">Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {overview.driverStandings.map((ds) => {
                          const team = ds.constructors[ds.constructors.length - 1];
                          return (
                            <tr key={ds.driver.driverId} className="hover:bg-elevated/50 transition-colors">
                              <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-ink">
                                {ds.positionText}
                              </td>
                              <td className="py-2.5 px-4">
                                <button
                                  type="button"
                                  onClick={() => onSelectDriver(ds.driver.driverId)}
                                  className="font-medium text-ink hover:text-accent transition-colors text-left cursor-pointer"
                                >
                                  {ds.driver.fullName}
                                </button>
                              </td>
                              <td className="py-2.5 px-4 text-xs text-muted">
                                {ds.driver.nationality || '—'}
                              </td>
                              <td className="py-2.5 px-4">
                                {team ? (
                                  <button
                                    type="button"
                                    onClick={() => onSelectConstructor(team.constructorId)}
                                    className="inline-flex items-center gap-2 text-xs text-muted hover:text-ink cursor-pointer"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-xs shrink-0"
                                      style={{ backgroundColor: team.color.accent }}
                                    />
                                    {team.name}
                                  </button>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums text-muted">
                                {ds.wins}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-ink">
                                {ds.points}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {subTab === 'constructors' && (
                <div className="rounded-lg bg-surface border border-line overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-line text-xs text-muted font-mono">
                          <th className="py-3 px-4 text-left font-medium">Pos</th>
                          <th className="py-3 px-4 text-left font-medium">Constructor</th>
                          <th className="py-3 px-4 text-left font-medium">Nationality</th>
                          <th className="py-3 px-4 text-right font-medium">Wins</th>
                          <th className="py-3 px-4 text-right font-medium">Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {overview.constructorStandings.map((cs) => (
                          <tr key={cs.constructor.constructorId} className="hover:bg-elevated/50 transition-colors">
                            <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-ink">
                              {cs.positionText}
                            </td>
                            <td className="py-2.5 px-4">
                              <button
                                type="button"
                                onClick={() => onSelectConstructor(cs.constructor.constructorId)}
                                className="inline-flex items-center gap-2.5 font-medium text-ink hover:text-accent transition-colors cursor-pointer"
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                                  style={{ backgroundColor: cs.constructor.color.accent }}
                                />
                                {cs.constructor.name}
                              </button>
                            </td>
                            <td className="py-2.5 px-4 text-xs text-muted">
                              {cs.constructor.nationality || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-muted">
                              {cs.wins}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-ink">
                              {cs.points}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
