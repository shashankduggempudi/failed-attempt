import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Play, Search } from 'lucide-react';
import type { DriverProfile, DriverSummary, TeamPalette } from '../types/f1';
import { f1Api } from '../lib/api';
import { formatPaceDelta } from '../lib/paceEngine';
import { SeasonPaceTimeline } from './Charts';

interface DriversViewProps {
  selectedDriverId: string | null;
  onSelectDriver: (driverId: string | null) => void;
  onSelectConstructor: (constructorId: string) => void;
  onTeamPaletteChange: (palette: TeamPalette) => void;
  onAddDriverToSim: (profile: DriverProfile) => void;
}

const FEATURED_DRIVERS = [
  { id: 'max_verstappen', label: 'Max Verstappen' },
  { id: 'hamilton', label: 'Lewis Hamilton' },
  { id: 'leclerc', label: 'Charles Leclerc' },
  { id: 'norris', label: 'Lando Norris' },
  { id: 'russell', label: 'George Russell' },
  { id: 'alonso', label: 'Fernando Alonso' },
  { id: 'michael_schumacher', label: 'Michael Schumacher' },
  { id: 'senna', label: 'Ayrton Senna' },
  { id: 'prost', label: 'Alain Prost' },
  { id: 'fangio', label: 'Juan Manuel Fangio' },
  { id: 'clark', label: 'Jim Clark' },
  { id: 'vettel', label: 'Sebastian Vettel' },
];

export function DriversView({
  selectedDriverId,
  onSelectDriver,
  onSelectConstructor,
  onTeamPaletteChange,
  onAddDriverToSim,
}: DriversViewProps) {
  const [drivers, setDrivers] = useState<DriverSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [query, setQuery] = useState('');
  const [letterFilter, setLetterFilter] = useState<string>('ALL');
  const [visibleLimit, setVisibleLimit] = useState(60);

  const [profile, setProfile] = useState<DriverProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    f1Api
      .getAllDrivers()
      .then((res) => {
        if (!cancelled) {
          setDrivers(res.drivers);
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
    if (!selectedDriverId) {
      setProfile(null);
      return;
    }
    let cancelled = false;
    setLoadingProfile(true);
    setProfileError(null);
    f1Api
      .getDriverProfile(selectedDriverId)
      .then((data) => {
        if (!cancelled) {
          setProfile(data);
          setLoadingProfile(false);
          onTeamPaletteChange(data.primaryTeam);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setProfileError(err instanceof Error ? err.message : 'Unable to load driver profile.');
          setLoadingProfile(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDriverId, onTeamPaletteChange]);

  const filteredDrivers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return drivers.filter((d) => {
      if (letterFilter !== 'ALL') {
        const first = (d.familyName || d.fullName).charAt(0).toUpperCase();
        if (first !== letterFilter) return false;
      }
      if (!q) return true;
      return (
        d.fullName.toLowerCase().includes(q) ||
        (d.code && d.code.toLowerCase().includes(q)) ||
        (d.nationality && d.nationality.toLowerCase().includes(q)) ||
        d.driverId.toLowerCase().includes(q)
      );
    });
  }, [drivers, query, letterFilter]);

  if (selectedDriverId) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectDriver(null)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            All Drivers ({drivers.length || '885'})
          </button>

          {profile && (
            <button
              type="button"
              onClick={() => onAddDriverToSim(profile)}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md text-xs font-medium bg-[var(--team-accent)] text-[var(--team-accent-fg)] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              Simulate in Custom Race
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
            {/* Driver Header */}
            <div className="p-6 rounded-lg bg-surface border border-line flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted font-mono">
                  <span>{profile.driver.nationality || 'International'}</span>
                  {profile.driver.dateOfBirth && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Born {profile.driver.dateOfBirth}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    {profile.careerStats.firstSeason > 0
                      ? profile.careerStats.firstSeason === profile.careerStats.lastSeason
                        ? `Active ${profile.careerStats.firstSeason}`
                        : `Active ${profile.careerStats.firstSeason}–${profile.careerStats.lastSeason}`
                      : 'Active'}{' '}
                    ({profile.careerStats.seasonsCount}{' '}
                    {profile.careerStats.seasonsCount === 1 ? 'season' : 'seasons'})
                  </span>
                </div>
                <div className="flex items-baseline gap-3 mt-1.5">
                  <h1 className="text-3xl font-semibold tracking-tight text-ink">
                    {profile.driver.fullName}
                  </h1>
                  {profile.driver.code && (
                    <span className="text-sm font-mono font-semibold text-accent">
                      {profile.driver.code}
                      {profile.driver.permanentNumber ? ` #${profile.driver.permanentNumber}` : ''}
                    </span>
                  )}
                </div>
                <div className="text-xs text-muted mt-1.5">
                  Signature Constructor: <span className="text-ink font-medium">{profile.primaryTeam.name}</span>
                  {' · '}
                  Best Finish:{' '}
                  <span className="font-mono text-ink">
                    {profile.careerStats.bestFinish ? `P${profile.careerStats.bestFinish}` : '—'}
                  </span>
                </div>
              </div>

              {/* Headline Pace Relative to Field Mean */}
              <div className="flex flex-wrap items-center gap-6 lg:border-l lg:border-line lg:pl-6">
                <div>
                  <div className="text-xs text-muted">Career Mean Speed Delta</div>
                  <div
                    className={`text-3xl font-mono font-bold tabular-nums mt-0.5 ${
                      profile.telemetry.overallDelta <= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatPaceDelta(profile.telemetry.overallDelta)}
                  </div>
                  <div className="text-xs text-subtle mt-0.5">
                    vs field mean per lap
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted">Mean Avg Speed</div>
                  <div className="text-2xl font-mono font-semibold tabular-nums text-ink mt-1">
                    {profile.telemetry.meanSpeedKph.toFixed(1)}{' '}
                    <span className="text-xs font-normal text-subtle">km/h</span>
                  </div>
                  <div className="text-xs text-subtle mt-0.5">All sessions & sectors</div>
                </div>
              </div>
            </div>

            {/* Career Totals Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { label: 'Championships', val: profile.careerStats.championships },
                { label: 'Races Started', val: profile.careerStats.races },
                { label: 'Wins', val: profile.careerStats.wins },
                { label: 'Podiums', val: profile.careerStats.podiums },
                { label: 'Pole Positions', val: profile.careerStats.poles },
                { label: 'Fastest Laps', val: profile.careerStats.fastestLaps },
                { label: 'Career Points', val: profile.careerStats.points },
              ].map((stat) => (
                <div key={stat.label} className="p-3.5 rounded-lg bg-surface border border-line">
                  <div className="text-xs text-muted">{stat.label}</div>
                  <div className="text-xl font-mono font-semibold tabular-nums text-ink mt-1">
                    {stat.val}
                  </div>
                </div>
              ))}
            </div>

            {/* Telemetry Splits: Conditions, Sectors, Sessions */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="p-5 rounded-lg bg-surface border border-line">
                <h2 className="text-sm font-semibold text-ink">Pace by Track Conditions</h2>
                <p className="text-xs text-muted mt-0.5">Relative to field mean across weather regimes</p>
                <div className="mt-4 space-y-2.5 text-sm">
                  {[
                    { label: 'Dry Slicks', delta: profile.telemetry.dryDelta },
                    { label: 'Damp / Intermediate', delta: profile.telemetry.interDelta },
                    { label: 'Heavy Wet', delta: profile.telemetry.wetDelta },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between py-1.5 border-b border-line last:border-0">
                      <span className="text-muted text-xs">{item.label}</span>
                      <span
                        className={`font-mono tabular-nums font-semibold text-xs ${
                          item.delta <= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatPaceDelta(item.delta)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-5 rounded-lg bg-surface border border-line">
                <h2 className="text-sm font-semibold text-ink">Pace by Track Sector</h2>
                <p className="text-xs text-muted mt-0.5">Decomposed sector contribution to mean lap</p>
                <div className="mt-4 space-y-2.5 text-sm">
                  {[
                    { label: 'Sector 1 · High-Speed / Power', delta: profile.telemetry.sector1Delta },
                    { label: 'Sector 2 · Technical / Aero', delta: profile.telemetry.sector2Delta },
                    { label: 'Sector 3 · Braking / Traction', delta: profile.telemetry.sector3Delta },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between py-1.5 border-b border-line last:border-0">
                      <span className="text-muted text-xs">{item.label}</span>
                      <span
                        className={`font-mono tabular-nums font-semibold text-xs ${
                          item.delta <= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatPaceDelta(item.delta)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-5 rounded-lg bg-surface border border-line">
                <h2 className="text-sm font-semibold text-ink">Pace by Official Session</h2>
                <p className="text-xs text-muted mt-0.5">Testing, Free Practice, Qualifying & Race</p>
                <div className="mt-4 space-y-2 text-sm">
                  {[
                    { label: 'Pre-Season Testing', delta: profile.telemetry.testingDelta },
                    { label: 'Free Practice (FP1–FP3)', delta: profile.telemetry.freePracticeDelta },
                    { label: 'Qualifying', delta: profile.telemetry.qualifyingDelta },
                    { label: 'Grand Prix Race Pace', delta: profile.telemetry.raceDelta },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between py-1 border-b border-line last:border-0">
                      <span className="text-muted text-xs">{item.label}</span>
                      <span
                        className={`font-mono tabular-nums font-semibold text-xs ${
                          item.delta <= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatPaceDelta(item.delta)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Season Pace Trajectory + Team History */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 p-5 rounded-lg bg-surface border border-line">
                <h2 className="text-base font-semibold text-ink">
                  Career Pace Delta Trajectory (vs Field Mean)
                </h2>
                <p className="text-xs text-muted mt-0.5 mb-3">
                  Season-by-season average delta in seconds relative to field mean (negative is faster).
                </p>
                <SeasonPaceTimeline
                  seasons={profile.seasons}
                  accentColor={profile.primaryTeam.accent}
                />
              </div>

              <div className="p-5 rounded-lg bg-surface border border-line">
                <h2 className="text-base font-semibold text-ink">Team History</h2>
                <p className="text-xs text-muted mt-0.5 mb-4">
                  Constructors raced for across career
                </p>
                <div className="space-y-2.5">
                  {profile.teamHistory.map((stint) => (
                    <button
                      key={stint.constructorId}
                      type="button"
                      onClick={() => onSelectConstructor(stint.constructorId)}
                      className="w-full text-left p-3 rounded-md bg-elevated/60 hover:bg-elevated border border-line transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: stint.color.accent }}
                          />
                          <span className="font-medium text-sm text-ink truncate">
                            {stint.constructorName}
                          </span>
                        </div>
                        <span className="text-xs font-mono text-muted shrink-0">
                          {stint.fromSeason === stint.toSeason
                            ? stint.fromSeason
                            : `${stint.fromSeason}–${stint.toSeason}`}
                        </span>
                      </div>
                      <div className="text-xs font-mono tabular-nums text-muted mt-1.5">
                        {stint.races} races · {stint.wins} wins · {stint.podiums} podiums · {stint.points} pts
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Separate Season Performances Table */}
            <div className="rounded-lg bg-surface border border-line overflow-hidden">
              <div className="px-5 py-4 border-b border-line">
                <h2 className="text-base font-semibold text-ink">
                  Separate Season Performances ({profile.seasons.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs text-muted font-mono">
                      <th className="py-3 px-4 text-left font-medium">Season</th>
                      <th className="py-3 px-4 text-left font-medium">Team</th>
                      <th className="py-3 px-4 text-left font-medium">Car Model</th>
                      <th className="py-3 px-3 text-right font-medium">Races</th>
                      <th className="py-3 px-3 text-right font-medium">Wins</th>
                      <th className="py-3 px-3 text-right font-medium">Podiums</th>
                      <th className="py-3 px-3 text-right font-medium">Poles</th>
                      <th className="py-3 px-3 text-right font-medium">Pts</th>
                      <th className="py-3 px-3 text-right font-medium">WDC</th>
                      <th className="py-3 px-4 text-right font-medium">Pace vs Mean</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {profile.seasons.map((s) => (
                      <tr key={s.season} className="hover:bg-elevated/50">
                        <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-ink">
                          {s.season}
                        </td>
                        <td className="py-2.5 px-4 text-ink">
                          {s.constructorIds[0] ? (
                            <button
                              type="button"
                              onClick={() => onSelectConstructor(s.constructorIds[s.constructorIds.length - 1])}
                              className="hover:text-accent transition-colors text-left cursor-pointer"
                            >
                              {s.constructorNames.join(' / ')}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-muted">{s.carModel}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                          {s.races}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink">
                          {s.wins}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                          {s.podiums}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                          {s.poles}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-ink">
                          {s.points}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-ink">
                          {s.championshipPosition ? `P${s.championshipPosition}` : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums text-xs font-semibold ${
                            s.paceDeltaVsMean <= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatPaceDelta(s.paceDeltaVsMean)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : null}
      </div>
    );
  }

  // --- Driver Directory View ---
  const alphabet = ['ALL', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-line">
        <div>
          <p className="text-xs text-muted font-mono">
            Complete Historical Roster · 1950–2026
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink mt-1">
            Formula 1 Driver Profiles
          </h1>
          <p className="text-sm text-muted mt-1">
            Every driver who has started one or more World Championship Grands Prix ({drivers.length || 885} drivers).
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleLimit(60);
            }}
            placeholder="Search by driver name, code, or nation…"
            aria-label="Search Formula 1 drivers"
            className="w-full h-10 pl-9 pr-3 rounded-md bg-surface border border-line text-sm text-ink placeholder:text-subtle focus:outline-none focus:border-accent"
          />
        </div>
      </div>

      {/* Notable Drivers Quick Access */}
      <div>
        <div className="text-xs font-medium text-muted mb-2.5">Notable Drivers & Champions</div>
        <div className="flex flex-wrap gap-2">
          {FEATURED_DRIVERS.map((fd) => (
            <button
              key={fd.id}
              type="button"
              onClick={() => onSelectDriver(fd.id)}
              className="px-3 py-1.5 rounded-md bg-surface border border-line hover:border-accent text-xs font-medium text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {fd.label}
            </button>
          ))}
        </div>
      </div>

      {/* Alphabet Filter */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {alphabet.map((ch) => (
          <button
            key={ch}
            type="button"
            onClick={() => {
              setLetterFilter(ch);
              setVisibleLimit(60);
            }}
            className={`px-2 py-1 text-xs font-mono rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              letterFilter === ch
                ? 'bg-[var(--team-accent)] text-[var(--team-accent-fg)] font-semibold'
                : 'text-muted hover:text-ink hover:bg-elevated'
            }`}
          >
            {ch}
          </button>
        ))}
      </div>

      {/* Drivers Table */}
      {loadingList ? (
        <div className="p-10 rounded-lg bg-surface border border-line text-center text-sm text-muted">
          Indexing all official Formula 1 drivers (1950–2026)…
        </div>
      ) : filteredDrivers.length === 0 ? (
        <div className="p-10 rounded-lg bg-surface border border-line text-center">
          <p className="text-sm text-muted">No drivers matched “{query}”.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setLetterFilter('ALL');
            }}
            className="mt-3 px-3.5 py-1.5 text-xs font-medium rounded-md border border-line bg-elevated text-ink cursor-pointer"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="rounded-lg bg-surface border border-line overflow-hidden">
          <div className="px-4 py-2.5 border-b border-line flex items-center justify-between text-xs text-muted font-mono">
            <span>
              Showing {Math.min(visibleLimit, filteredDrivers.length)} of {filteredDrivers.length} drivers
            </span>
            <span>Select any driver for full telemetry & career profile</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:gap-px bg-line">
            {filteredDrivers.slice(0, visibleLimit).map((drv) => (
              <button
                key={drv.driverId}
                type="button"
                onClick={() => onSelectDriver(drv.driverId)}
                className="flex items-center justify-between gap-3 p-3.5 bg-surface hover:bg-elevated/70 transition-colors text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm text-ink truncate">
                    {drv.fullName}
                  </div>
                  <div className="text-xs text-muted font-mono mt-0.5 truncate">
                    {drv.nationality || '—'}
                    {drv.dateOfBirth ? ` · ${drv.dateOfBirth.slice(0, 4)}` : ''}
                    {drv.code ? ` · ${drv.code}` : ''}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-subtle shrink-0" />
              </button>
            ))}
          </div>

          {filteredDrivers.length > visibleLimit && (
            <div className="p-4 border-t border-line text-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 90)}
                className="px-4 py-2 text-xs font-medium rounded-md border border-line bg-elevated hover:bg-surface text-ink transition-colors cursor-pointer"
              >
                Load More Drivers ({filteredDrivers.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
