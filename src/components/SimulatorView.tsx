import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  ConstructorSummary,
  DriverProfile,
  DriverSummary,
  SimConfig,
  SimDriverEntry,
  SimResult,
  UpcomingRaceBundle,
  WeatherMode,
} from '../types/f1';
import { f1Api } from '../lib/api';
import { CIRCUITS, getCircuitProfile } from '../data/circuits';
import { SIM_PRESETS } from '../data/presets';
import { getCarModelInfo } from '../data/carModels';
import { getTeamPalette } from '../data/teamColors';
import { formatLapTime, formatPaceDelta, stableSignedUnit } from '../lib/paceEngine';
import { computeProjectedFinalStandings, simulateRace } from '../lib/raceSimulator';
import { CircuitReplayCanvas, LapPositionChart } from './Charts';

interface SimulatorViewProps {
  injectedDriver: DriverProfile | null;
  onConsumeInjectedDriver: () => void;
  onSelectDriver: (driverId: string) => void;
}

const COMPOUND_TEXT: Record<string, string> = {
  SOFT: 'S',
  MEDIUM: 'M',
  HARD: 'H',
  INTER: 'I',
  WET: 'W',
};

const COMPOUND_CLASS: Record<string, string> = {
  SOFT: 'text-red-600 dark:text-red-400',
  MEDIUM: 'text-amber-600 dark:text-amber-400',
  HARD: 'text-slate-700 dark:text-slate-200',
  INTER: 'text-emerald-600 dark:text-emerald-400',
  WET: 'text-blue-600 dark:text-blue-400',
};

export function SimulatorView({
  injectedDriver,
  onConsumeInjectedDriver,
  onSelectDriver,
}: SimulatorViewProps) {
  const [simMode, setSimMode] = useState<'upcoming' | 'custom'>(
    injectedDriver ? 'custom' : 'upcoming'
  );
  const simModeRef = useRef<'upcoming' | 'custom'>(simMode);
  simModeRef.current = simMode;
  const [upcoming, setUpcoming] = useState<UpcomingRaceBundle | null>(null);
  const [loadingUpcoming, setLoadingUpcoming] = useState(true);

  const [allDrivers, setAllDrivers] = useState<DriverSummary[]>([]);
  const [allConstructors, setAllConstructors] = useState<ConstructorSummary[]>([]);

  // Shared / Active Simulation Configuration
  const [raceName, setRaceName] = useState('Abu Dhabi Grand Prix');
  const [circuitId, setCircuitId] = useState('yas_marina');
  const [laps, setLaps] = useState(58);
  const [weather, setWeather] = useState<WeatherMode>('dry');
  const [rainChangeLap, setRainChangeLap] = useState(20);
  const [trackTempC, setTrackTempC] = useState(31);
  const [tyreDegMultiplier, setTyreDegMultiplier] = useState(1.0);
  const [safetyCarProbMultiplier, setSafetyCarProbMultiplier] = useState(1.0);
  const [equalMachinery, setEqualMachinery] = useState(false);
  const [gridOrderMode, setGridOrderMode] = useState<'qualifying' | 'custom'>('qualifying');
  const [seed, setSeed] = useState(20261206);
  const [entries, setEntries] = useState<SimDriverEntry[]>(SIM_PRESETS[1].entries);

  // Add Driver Modal/Drawer inline search
  const [addSearch, setAddSearch] = useState('');
  const [addDriverSeason, setAddDriverSeason] = useState(2024);
  const [addConstructorId, setAddConstructorId] = useState('ferrari');
  const [addCarSeason, setAddCarSeason] = useState(2024);
  const [addingDriverId, setAddingDriverId] = useState<string | null>(null);

  // Simulation Output & Playback
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [resultTab, setResultTab] = useState<'replay' | 'classification' | 'standings'>('replay');
  const [standingsScope, setStandingsScope] = useState<'drivers' | 'constructors'>('drivers');
  const [scrubLap, setScrubLap] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 2 | 4>(2);

  useEffect(() => {
    let cancelled = false;
    f1Api
      .getUpcomingRace()
      .then((bundle) => {
        if (cancelled) return;
        setUpcoming(bundle);
        setLoadingUpcoming(false);
        if (simModeRef.current === 'upcoming') {
          applyUpcomingBundle(bundle, 20261206);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingUpcoming(false);
      });

    f1Api
      .getAllDrivers()
      .then((r) => {
        if (!cancelled) setAllDrivers(r.drivers);
      })
      .catch(() => undefined);
    f1Api
      .getAllConstructors()
      .then((r) => {
        if (!cancelled) setAllConstructors(r.constructors);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  // Handle driver sent from Driver Profile -> "Simulate in Custom Race"
  useEffect(() => {
    if (!injectedDriver) return;
    simModeRef.current = 'custom';
    setSimMode('custom');
    const latestSeason = injectedDriver.seasons[0];
    const cId = latestSeason?.constructorIds[0] || 'ferrari';
    const cName = latestSeason?.constructorNames[0] || 'Ferrari';
    const yr = latestSeason?.season || 2024;
    const carInfo = getCarModelInfo(cId, cName, yr);

    const newEntry: SimDriverEntry = {
      slotId: `custom_${Date.now()}_${injectedDriver.driver.driverId}`,
      driverId: injectedDriver.driver.driverId,
      driverName: injectedDriver.driver.fullName,
      code: injectedDriver.driver.code || injectedDriver.driver.familyName.slice(0, 3).toUpperCase(),
      driverSeason: yr,
      driverPaceDelta: injectedDriver.telemetry.overallDelta,
      wetSkillDelta: Number((injectedDriver.telemetry.wetDelta - injectedDriver.telemetry.dryDelta).toFixed(3)),
      consistency: 93,
      constructorId: cId,
      constructorName: cName,
      carSeason: yr,
      carModel: carInfo.model,
      carPaceDelta: Number(((latestSeason?.paceDeltaVsMean ?? 0) * 0.65).toFixed(3)),
      carReliability: latestSeason?.reliabilityRate ?? 92,
      carTyrePreservation: 89,
      carColor: getTeamPalette(cId, cName).accent,
      gridPosition: 1,
    };

    setEntries((prev) => {
      const base = prev.length > 0 ? prev : SIM_PRESETS[0].entries;
      const filtered = base.filter((e) => e.driverId !== newEntry.driverId);
      return [newEntry, ...filtered].slice(0, 24).map((e, i) => ({
        ...e,
        gridPosition: i + 1,
      }));
    });
    setRaceName('Custom Cross-Era Grand Prix');
    setSimResult(null);
    onConsumeInjectedDriver();
  }, [injectedDriver, onConsumeInjectedDriver]);

  const applyUpcomingBundle = (bundle: UpcomingRaceBundle, useSeed: number) => {
    setRaceName(`${bundle.season} ${bundle.race.raceName}`);
    setCircuitId(bundle.circuit.circuitId);
    setLaps(bundle.circuit.laps);
    setRainChangeLap(Math.max(6, Math.round(bundle.circuit.laps * 0.38)));
    setWeather(bundle.forecast.weather);
    setTrackTempC(bundle.forecast.trackTempC);
    setTyreDegMultiplier(1.0);
    setSafetyCarProbMultiplier(1.0);
    setEqualMachinery(false);
    setGridOrderMode('qualifying');
    setEntries(bundle.gridEntries);

    const cfg: SimConfig = {
      mode: 'upcoming',
      raceName: `${bundle.season} ${bundle.race.raceName}`,
      circuitId: bundle.circuit.circuitId,
      laps: bundle.circuit.laps,
      weather: bundle.forecast.weather,
      trackTempC: bundle.forecast.trackTempC,
      tyreDegMultiplier: 1.0,
      safetyCarProbMultiplier: 1.0,
      equalMachinery: false,
      gridOrderMode: 'qualifying',
      seed: useSeed,
      entries: bundle.gridEntries,
    };
    const res = simulateRace(cfg);
    setSimResult(res);
    setScrubLap(res.lapSnapshots.length);
    setIsPlaying(false);
  };

  const handleRunSimulation = (overrideSeed?: number) => {
    if (entries.length === 0) return;
    const useSeed = overrideSeed ?? seed;
    const cfg: SimConfig = {
      mode: simMode,
      raceName,
      circuitId,
      laps,
      weather,
      rainChangeLap: weather === 'dynamic' ? rainChangeLap : undefined,
      trackTempC,
      tyreDegMultiplier,
      safetyCarProbMultiplier,
      equalMachinery,
      gridOrderMode,
      seed: useSeed,
      entries,
    };
    const res = simulateRace(cfg);
    setSimResult(res);
    setScrubLap(res.lapSnapshots.length);
    setIsPlaying(false);
  };

  // Playback animation timer for lap scrubber
  useEffect(() => {
    if (!isPlaying || !simResult) return;
    const total = simResult.lapSnapshots.length;
    const interval = setInterval(() => {
      setScrubLap((prev) => {
        if (prev >= total) {
          setIsPlaying(false);
          return total;
        }
        return prev + 1;
      });
    }, Math.round(650 / playbackSpeed));
    return () => clearInterval(interval);
  }, [isPlaying, simResult, playbackSpeed]);

  const handleSwitchMode = (nextMode: 'upcoming' | 'custom') => {
    setSimMode(nextMode);
    if (nextMode === 'upcoming' && upcoming) {
      applyUpcomingBundle(upcoming, seed);
    } else if (nextMode === 'custom') {
      const preset = SIM_PRESETS[0]; // 24-car All-Time Legends default for custom mode
      setRaceName('All-Time Legends Grand Prix (24 Grid)');
      setCircuitId(preset.defaultCircuitId);
      const circ = getCircuitProfile(preset.defaultCircuitId);
      setLaps(circ.laps);
      setEntries(preset.entries);
      setSimResult(null);
    }
  };

  const handleLoadPreset = (presetId: string) => {
    const preset = SIM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const circ = getCircuitProfile(preset.defaultCircuitId);
    setRaceName(preset.label);
    setCircuitId(preset.defaultCircuitId);
    setLaps(circ.laps);
    setEntries(preset.entries);
    setSimResult(null);
  };

  const handleAddCustomDriver = async (driver: DriverSummary) => {
    if (entries.length >= 24) return;
    setAddingDriverId(driver.driverId);

    let driverPace = Number((stableSignedUnit(`${driver.driverId}-${addDriverSeason}`) * 0.42).toFixed(3));
    let wetDelta = Number((stableSignedUnit(`${driver.driverId}-wet`) * 0.24).toFixed(3));
    let actualSeason = addDriverSeason;

    try {
      const prof = await f1Api.getDriverProfile(driver.driverId);
      const matchedSeason = prof.seasons.find((s) => s.season === addDriverSeason) || prof.seasons[0];
      if (matchedSeason) {
        driverPace = matchedSeason.paceDeltaVsMean;
        actualSeason = matchedSeason.season;
      } else {
        driverPace = prof.telemetry.overallDelta;
      }
      wetDelta = Number((prof.telemetry.wetDelta - prof.telemetry.dryDelta).toFixed(3));
    } catch {
      // Fallback to deterministic estimate if profile fetch fails
    }

    const ctor = allConstructors.find((c) => c.constructorId === addConstructorId);
    const cName = ctor?.name || addConstructorId;
    const carInfo = getCarModelInfo(addConstructorId, cName, addCarSeason);
    const carPace = Number((stableSignedUnit(`${addConstructorId}-${addCarSeason}-car`) * 0.35).toFixed(3));

    const entry: SimDriverEntry = {
      slotId: `c_${Date.now()}_${driver.driverId}_${Math.floor(Math.random() * 1000)}`,
      driverId: driver.driverId,
      driverName: driver.fullName,
      code: driver.code || driver.familyName.slice(0, 3).toUpperCase(),
      driverSeason: actualSeason,
      driverPaceDelta: driverPace,
      wetSkillDelta: wetDelta,
      consistency: 91,
      constructorId: addConstructorId,
      constructorName: cName,
      carSeason: addCarSeason,
      carModel: carInfo.model,
      carPaceDelta: carPace,
      carReliability: addCarSeason >= 2015 ? 94 : addCarSeason >= 2000 ? 89 : 81,
      carTyrePreservation: 88,
      carColor: getTeamPalette(addConstructorId, cName).accent,
      gridPosition: entries.length + 1,
    };

    setEntries((prev) => [...prev, entry].slice(0, 24));
    setAddSearch('');
    setAddingDriverId(null);
  };

  const handleUpdateSlotCar = (slotId: string, constructorId: string, carYear: number) => {
    const safeYear = Number.isFinite(carYear) ? Math.max(1950, Math.min(2026, Math.round(carYear))) : 2024;
    const ctor = allConstructors.find((c) => c.constructorId === constructorId);
    const cName = ctor?.name || constructorId;
    const carInfo = getCarModelInfo(constructorId, cName, safeYear);
    setEntries((prev) =>
      prev.map((e) =>
        e.slotId === slotId
          ? {
              ...e,
              constructorId,
              constructorName: cName,
              carSeason: safeYear,
              carModel: carInfo.model,
              carColor: getTeamPalette(constructorId, cName).accent,
            }
          : e
      )
    );
  };

  const handleUpdateSlotDriverSeason = (slotId: string, newSeason: number) => {
    const safeSeason = Number.isFinite(newSeason) ? Math.max(1950, Math.min(2026, Math.round(newSeason))) : 2024;
    setEntries((prev) =>
      prev.map((e) => {
        if (e.slotId !== slotId) return e;
        const deltaShift =
          (stableSignedUnit(`${e.driverId}-${safeSeason}`) -
            stableSignedUnit(`${e.driverId}-${e.driverSeason}`)) *
          0.04;
        const nextPace = Math.max(-0.85, Math.min(1.2, e.driverPaceDelta + deltaShift));
        return {
          ...e,
          driverSeason: safeSeason,
          driverPaceDelta: Number(nextPace.toFixed(3)),
        };
      })
    );
  };

  const moveSlot = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= entries.length) return;
    setEntries((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy.map((e, i) => ({ ...e, gridPosition: i + 1 }));
    });
  };

  const removeSlot = (slotId: string) => {
    setEntries((prev) =>
      prev.filter((e) => e.slotId !== slotId).map((e, i) => ({ ...e, gridPosition: i + 1 }))
    );
  };

  const matchingAddDrivers = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    if (!q) return [];
    return allDrivers
      .filter(
        (d) =>
          d.fullName.toLowerCase().includes(q) ||
          (d.code && d.code.toLowerCase().includes(q)) ||
          d.driverId.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [allDrivers, addSearch]);

  const activeCircuit = useMemo(() => getCircuitProfile(circuitId, raceName), [circuitId, raceName]);
  const activeSnapshot = useMemo(() => {
    if (!simResult || simResult.lapSnapshots.length === 0) return null;
    const idx = Math.max(0, Math.min(simResult.lapSnapshots.length - 1, scrubLap - 1));
    return simResult.lapSnapshots[idx];
  }, [simResult, scrubLap]);

  const projectedStandings = useMemo(() => {
    if (!simResult) return null;
    if (simMode === 'upcoming' && upcoming && upcoming.driverStandings.length > 0) {
      return computeProjectedFinalStandings(
        simResult,
        upcoming.driverStandings,
        upcoming.constructorStandings
      );
    }
    return computeProjectedFinalStandings(simResult);
  }, [simResult, simMode, upcoming]);

  const quickConstructors = useMemo(() => {
    const topIds = [
      'ferrari',
      'mercedes',
      'red_bull',
      'mclaren',
      'williams',
      'aston_martin',
      'alpine',
      'haas',
      'audi',
      'cadillac',
      'rb',
      'team_lotus',
      'renault',
      'brawn',
      'benetton',
      'brabham',
      'tyrrell',
      'alfa',
    ];
    const map = new Map(allConstructors.map((c) => [c.constructorId, c]));
    return topIds.map((id) => ({
      constructorId: id,
      name: map.get(id)?.name || getTeamPalette(id).name,
    }));
  }, [allConstructors]);

  return (
    <div className="space-y-6">
      {/* Header + Mode Switch */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-line">
        <div>
          <p className="text-xs text-muted font-mono">
            Monte Carlo Telemetry Physics & Strategy Engine
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink mt-1">
            Formula 1 Race Simulator
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-elevated rounded-lg self-start md:self-auto">
          <button
            type="button"
            onClick={() => handleSwitchMode('upcoming')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              simMode === 'upcoming' ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
            }`}
          >
            Upcoming Race Forecast
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode('custom')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              simMode === 'custom' ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
            }`}
          >
            Custom Race Builder (Up to 24)
          </button>
        </div>
      </div>

      {/* Main Asymmetric Split Console */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Configuration Column */}
        <div className="xl:col-span-4 space-y-4">
          {simMode === 'upcoming' ? (
            <div className="p-5 rounded-lg bg-surface border border-line space-y-4">
              {loadingUpcoming ? (
                <div className="text-sm text-muted">Loading next official Grand Prix…</div>
              ) : upcoming ? (
                <>
                  <div>
                    <div className="text-xs font-mono text-accent font-semibold">
                      Next Scheduled Round · Round {upcoming.race.round}
                    </div>
                    <h2 className="text-lg font-semibold text-ink mt-0.5">
                      {upcoming.season} {upcoming.race.raceName}
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      {upcoming.circuit.name} ({upcoming.race.locality}, {upcoming.race.country}) ·{' '}
                      {upcoming.race.date}
                    </p>
                  </div>

                  <div className="p-3 rounded-md bg-elevated/70 border border-line text-xs text-muted space-y-1">
                    <div className="font-medium text-ink">Current Race Intelligence</div>
                    <div>{upcoming.forecast.summary}</div>
                    <div className="font-mono tabular-nums text-[11px] pt-1">
                      Grid: {entries.length} active 2026 entrants · {laps} laps · Pit loss{' '}
                      {upcoming.circuit.pitLossSec.toFixed(1)}s
                    </div>
                  </div>
                </>
              ) : null}

              {/* Allow tweaking weather/conditions even for Upcoming Race what-if analysis */}
              <div className="space-y-3 pt-2 border-t border-line">
                <div className="text-xs font-medium text-ink">Race Conditions Override</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="up-weather" className="block text-[11px] text-muted mb-1">
                      Weather
                    </label>
                    <select
                      id="up-weather"
                      value={weather}
                      onChange={(e) => setWeather(e.target.value as WeatherMode)}
                      className="w-full h-9 px-2.5 rounded-md bg-elevated border border-line text-xs text-ink"
                    >
                      <option value="dry">Dry</option>
                      <option value="light_rain">Light Rain (Inter)</option>
                      <option value="heavy_rain">Heavy Rain (Wet)</option>
                      <option value="dynamic">Dynamic Rain</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="up-temp" className="block text-[11px] text-muted mb-1">
                      Track Temp (°C)
                    </label>
                    <input
                      id="up-temp"
                      type="number"
                      min={10}
                      max={55}
                      value={trackTempC}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) setTrackTempC(Math.max(10, Math.min(55, v)));
                      }}
                      className="w-full h-9 px-2.5 rounded-md bg-elevated border border-line text-xs font-mono text-ink"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => handleRunSimulation()}
                    className="flex-1 h-10 px-4 rounded-md bg-[var(--team-accent)] text-[var(--team-accent-fg)] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Simulate {upcoming?.race.raceName || 'Race'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextSeed = seed + 137;
                      setSeed(nextSeed);
                      handleRunSimulation(nextSeed);
                    }}
                    aria-label="Run simulation with new random seed"
                    title="Re-roll race scenario"
                    className="h-10 px-3 rounded-md border border-line bg-elevated hover:bg-surface text-ink cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Custom Race Configuration Panel */
            <div className="p-5 rounded-lg bg-surface border border-line space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-ink">Circuit & Race Rules</h2>
                <p className="text-xs text-muted mt-0.5">
                  Configure track, weather, eras, and up to 24 grid entries.
                </p>
              </div>

              {/* Quick Grid Presets */}
              <div className="space-y-1.5">
                <div className="text-[11px] text-muted">Quick Grid Presets</div>
                <div className="flex flex-wrap gap-1.5">
                  {SIM_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleLoadPreset(p.id)}
                      className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-elevated hover:bg-canvas border border-line text-ink transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="sim-circuit" className="block text-[11px] text-muted mb-1">
                    Circuit
                  </label>
                  <select
                    id="sim-circuit"
                    value={circuitId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setCircuitId(id);
                      const c = getCircuitProfile(id);
                      setLaps(c.laps);
                    }}
                    className="w-full h-9 px-2.5 rounded-md bg-elevated border border-line text-xs text-ink"
                  >
                    {CIRCUITS.map((c) => (
                      <option key={c.circuitId} value={c.circuitId}>
                        {c.name} ({c.country}) · {c.laps} laps
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="sim-weather" className="block text-[11px] text-muted mb-1">
                      Weather
                    </label>
                    <select
                      id="sim-weather"
                      value={weather}
                      onChange={(e) => setWeather(e.target.value as WeatherMode)}
                      className="w-full h-9 px-2.5 rounded-md bg-elevated border border-line text-xs text-ink"
                    >
                      <option value="dry">Dry</option>
                      <option value="light_rain">Light Rain (Inter)</option>
                      <option value="heavy_rain">Heavy Rain (Wet)</option>
                      <option value="dynamic">Dynamic Weather</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sim-laps" className="block text-[11px] text-muted mb-1">
                      Race Distance (Laps)
                    </label>
                    <input
                      id="sim-laps"
                      type="number"
                      min={10}
                      max={85}
                      value={laps}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (!Number.isFinite(v)) return;
                        const clamped = Math.max(10, Math.min(85, Math.round(v)));
                        setLaps(clamped);
                        setRainChangeLap((prev) => Math.max(4, Math.min(Math.max(8, clamped - 8), prev)));
                      }}
                      className="w-full h-9 px-2.5 rounded-md bg-elevated border border-line text-xs font-mono text-ink"
                    />
                  </div>
                </div>

                {weather === 'dynamic' && (
                  <div>
                    <div className="flex justify-between text-[11px] text-muted mb-1">
                      <label htmlFor="sim-rain-lap">Rain Onset Lap</label>
                      <span className="font-mono text-ink">Lap {rainChangeLap}</span>
                    </div>
                    <input
                      id="sim-rain-lap"
                      type="range"
                      min={4}
                      max={Math.max(8, laps - 8)}
                      value={Math.min(rainChangeLap, Math.max(8, laps - 8))}
                      onChange={(e) => setRainChangeLap(Number(e.target.value))}
                      className="w-full accent-[var(--team-accent)]"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="sim-temp" className="block text-[11px] text-muted mb-1">
                      Track Temp (°C)
                    </label>
                    <input
                      id="sim-temp"
                      type="number"
                      min={10}
                      max={55}
                      value={trackTempC}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) setTrackTempC(Math.max(10, Math.min(55, v)));
                      }}
                      className="w-full h-9 px-2.5 rounded-md bg-elevated border border-line text-xs font-mono text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="sim-grid-mode" className="block text-[11px] text-muted mb-1">
                      Starting Grid
                    </label>
                    <select
                      id="sim-grid-mode"
                      value={gridOrderMode}
                      onChange={(e) => setGridOrderMode(e.target.value as 'qualifying' | 'custom')}
                      className="w-full h-9 px-2.5 rounded-md bg-elevated border border-line text-xs text-ink"
                    >
                      <option value="qualifying">Simulate Qualifying</option>
                      <option value="custom">Use Custom Grid Order</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <div>
                    <div className="flex justify-between text-[11px] text-muted mb-1">
                      <label htmlFor="sim-tyre-deg">Tyre Degradation</label>
                      <span className="font-mono text-ink">{tyreDegMultiplier.toFixed(1)}x</span>
                    </div>
                    <input
                      id="sim-tyre-deg"
                      type="range"
                      min={0.6}
                      max={1.6}
                      step={0.1}
                      value={tyreDegMultiplier}
                      onChange={(e) => setTyreDegMultiplier(Number(e.target.value))}
                      className="w-full accent-[var(--team-accent)]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-muted mb-1">
                      <label htmlFor="sim-sc-prob">Safety Car Probability</label>
                      <span className="font-mono text-ink">{safetyCarProbMultiplier.toFixed(1)}x</span>
                    </div>
                    <input
                      id="sim-sc-prob"
                      type="range"
                      min={0}
                      max={2}
                      step={0.2}
                      value={safetyCarProbMultiplier}
                      onChange={(e) => setSafetyCarProbMultiplier(Number(e.target.value))}
                      className="w-full accent-[var(--team-accent)]"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-xs text-ink cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={equalMachinery}
                    onChange={(e) => setEqualMachinery(e.target.checked)}
                    className="rounded border-line accent-[var(--team-accent)]"
                  />
                  <span>Equal Machinery Mode (pure driver pace comparison)</span>
                </label>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => handleRunSimulation()}
                    disabled={entries.length === 0}
                    className="flex-1 h-10 px-4 rounded-md bg-[var(--team-accent)] text-[var(--team-accent-fg)] text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Start Simulation ({entries.length} Cars)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextSeed = seed + 137;
                      setSeed(nextSeed);
                      handleRunSimulation(nextSeed);
                    }}
                    aria-label="Run with new seed"
                    title="Re-roll race scenario"
                    className="h-10 px-3 rounded-md border border-line bg-elevated hover:bg-surface text-ink cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Custom Grid Editor (up to 24 slots) */}
          {simMode === 'custom' && (
            <div className="p-5 rounded-lg bg-surface border border-line space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">
                  Grid Roster ({entries.length} / 24)
                </h2>
                {entries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEntries([]);
                      setSimResult(null);
                    }}
                    className="text-xs text-muted hover:text-rose-500 cursor-pointer"
                  >
                    Clear Grid
                  </button>
                )}
              </div>

              {/* Add any F1 driver from 1950–2026 */}
              <div className="p-3 rounded-md bg-elevated/70 border border-line space-y-2.5">
                <div className="text-[11px] font-medium text-ink">
                  Add Any F1 Driver (1950–2026)
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={addSearch}
                    onChange={(e) => setAddSearch(e.target.value)}
                    placeholder="Type driver name (e.g. Senna, Fangio, Leclerc)…"
                    aria-label="Search driver to add to custom race grid"
                    disabled={entries.length >= 24}
                    className="w-full h-8 pl-8 pr-2.5 rounded-md bg-surface border border-line text-xs text-ink placeholder:text-subtle"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div>
                    <label htmlFor="add-drv-yr" className="text-muted block mb-0.5">
                      Driver Season
                    </label>
                    <input
                      id="add-drv-yr"
                      type="number"
                      min={1950}
                      max={2026}
                      value={addDriverSeason}
                      onChange={(e) => setAddDriverSeason(Number(e.target.value))}
                      className="w-full h-7 px-2 rounded bg-surface border border-line font-mono text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="add-car-team" className="text-muted block mb-0.5">
                      Car Team
                    </label>
                    <select
                      id="add-car-team"
                      value={addConstructorId}
                      onChange={(e) => setAddConstructorId(e.target.value)}
                      className="w-full h-7 px-1.5 rounded bg-surface border border-line text-ink"
                    >
                      {quickConstructors.map((c) => (
                        <option key={c.constructorId} value={c.constructorId}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="add-car-yr" className="text-muted block mb-0.5">
                      Car Year
                    </label>
                    <input
                      id="add-car-yr"
                      type="number"
                      min={1950}
                      max={2026}
                      value={addCarSeason}
                      onChange={(e) => setAddCarSeason(Number(e.target.value))}
                      className="w-full h-7 px-2 rounded bg-surface border border-line font-mono text-ink"
                    />
                  </div>
                </div>

                {matchingAddDrivers.length > 0 && (
                  <div className="rounded-md bg-surface border border-line divide-y divide-line max-h-44 overflow-y-auto">
                    {matchingAddDrivers.map((d) => (
                      <button
                        key={d.driverId}
                        type="button"
                        disabled={addingDriverId === d.driverId || entries.length >= 24}
                        onClick={() => handleAddCustomDriver(d)}
                        className="w-full px-2.5 py-2 flex items-center justify-between text-xs hover:bg-elevated text-left cursor-pointer"
                      >
                        <span className="font-medium text-ink">
                          {d.fullName}{' '}
                          <span className="text-muted font-normal">({d.nationality || 'F1'})</span>
                        </span>
                        <span className="inline-flex items-center gap-1 text-accent font-medium">
                          <Plus className="w-3 h-3" />
                          {addingDriverId === d.driverId ? 'Adding…' : 'Add'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Editable Grid Slots List */}
              <div className="max-h-[380px] overflow-y-auto divide-y divide-line border border-line rounded-md">
                {entries.map((entry, idx) => (
                  <div key={entry.slotId} className="p-2.5 bg-surface space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] text-subtle w-5 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: entry.carColor }}
                        />
                        <span className="text-xs font-medium text-ink truncate">
                          {entry.driverName}
                        </span>
                        <span className="text-[11px] font-mono text-muted">
                          {formatPaceDelta(entry.driverPaceDelta)}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveSlot(idx, -1)}
                          aria-label={`Move ${entry.driverName} up`}
                          className="p-1 text-subtle hover:text-ink cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSlot(idx, 1)}
                          aria-label={`Move ${entry.driverName} down`}
                          className="p-1 text-subtle hover:text-ink cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSlot(entry.slotId)}
                          aria-label={`Remove ${entry.driverName}`}
                          className="p-1 text-subtle hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 pl-7 text-[11px]">
                      <input
                        type="number"
                        min={1950}
                        max={2026}
                        aria-label={`${entry.driverName} driver season`}
                        value={entry.driverSeason}
                        onChange={(e) =>
                          handleUpdateSlotDriverSeason(entry.slotId, Number(e.target.value))
                        }
                        title="Driver Season Form"
                        className="h-6 px-1.5 rounded bg-elevated border border-line font-mono text-ink"
                      />
                      <select
                        aria-label={`${entry.driverName} car constructor`}
                        value={entry.constructorId}
                        onChange={(e) =>
                          handleUpdateSlotCar(entry.slotId, e.target.value, entry.carSeason)
                        }
                        className="h-6 px-1 rounded bg-elevated border border-line text-ink"
                      >
                        {!quickConstructors.some((c) => c.constructorId === entry.constructorId) && (
                          <option value={entry.constructorId}>{entry.constructorName}</option>
                        )}
                        {quickConstructors.map((c) => (
                          <option key={c.constructorId} value={c.constructorId}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1950}
                        max={2026}
                        aria-label={`${entry.driverName} car model year`}
                        value={entry.carSeason}
                        onChange={(e) =>
                          handleUpdateSlotCar(entry.slotId, entry.constructorId, Number(e.target.value))
                        }
                        title={`Car Model: ${entry.carModel}`}
                        className="h-6 px-1.5 rounded bg-elevated border border-line font-mono text-ink"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Simulation Output Viewport */}
        <div className="xl:col-span-8 space-y-5">
          {!simResult ? (
            <div className="p-10 rounded-lg bg-surface border border-line space-y-5">
              <CircuitReplayCanvas circuit={activeCircuit} snapshot={null} results={[]} />
              <div className="text-center space-y-2">
                <h2 className="text-lg font-semibold text-ink">
                  Ready to Simulate {raceName}
                </h2>
                <p className="text-sm text-muted max-w-lg mx-auto">
                  {entries.length} drivers configured on the grid at {activeCircuit.name}. Adjust track, weather, driver eras, or car models on the left, then start the simulation.
                </p>
                <button
                  type="button"
                  onClick={() => handleRunSimulation()}
                  className="mt-2 h-10 px-6 rounded-md bg-[var(--team-accent)] text-[var(--team-accent-fg)] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run Simulation Now
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Podium & Fastest Lap Headline Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {simResult.results.slice(0, 3).map((r) => (
                  <div key={r.slotId} className="p-4 rounded-lg bg-surface border border-line">
                    <div className="flex items-center justify-between text-xs font-mono text-muted">
                      <span>P{r.position} · {r.gapText}</span>
                      <span>Win {r.winProbabilityPct}%</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: r.carColor }}
                      />
                      <button
                        type="button"
                        onClick={() => onSelectDriver(r.driverId)}
                        className="text-base font-display font-semibold text-ink hover:text-accent truncate cursor-pointer"
                      >
                        {r.driverName}
                      </button>
                    </div>
                    <div className="text-xs text-muted mt-1 truncate">
                      {r.carModel} · {r.driverSeason} form · {r.pitStops} stop{r.pitStops === 1 ? '' : 's'}
                    </div>
                  </div>
                ))}
              </div>

              {/* Result View Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Simulation result views"
                  className="inline-flex items-center gap-1 p-1 rounded-lg bg-elevated border border-line"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={resultTab === 'replay'}
                    onClick={() => setResultTab('replay')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      resultTab === 'replay'
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Race Replay
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={resultTab === 'classification'}
                    onClick={() => setResultTab('classification')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      resultTab === 'classification'
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Race Classification ({simResult.results.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={resultTab === 'standings'}
                    onClick={() => setResultTab('standings')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      resultTab === 'standings'
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Final Standings
                  </button>
                </div>

                <div className="text-xs font-mono text-muted">
                  Fastest Lap: {simResult.fastestLap.code}{' '}
                  {formatLapTime(simResult.fastestLap.timeSec)} (L{simResult.fastestLap.lap})
                </div>
              </div>

              {resultTab === 'replay' && (
                <>
                  {/* Live Circuit Replay & Lap Scrubber */}
                  <div className="p-5 rounded-lg bg-surface border border-line space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-semibold text-ink">
                          Lap-by-Lap Race Replay · {simResult.config.raceName}
                        </h2>
                        <div className="text-xs text-muted font-mono mt-0.5">
                          Lap {scrubLap} / {simResult.lapSnapshots.length}
                          {activeSnapshot ? ` · ${activeSnapshot.weather}` : ''}
                          {activeSnapshot?.safetyCar ? ' · Safety Car Deployed' : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (scrubLap >= simResult.lapSnapshots.length) {
                              setScrubLap(1);
                            }
                            setIsPlaying((p) => !p);
                          }}
                          className="h-8 px-3 rounded-md bg-elevated hover:bg-canvas border border-line text-xs font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          {isPlaying ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          {isPlaying ? 'Pause' : 'Replay'}
                        </button>
                        <select
                          aria-label="Replay Speed"
                          value={playbackSpeed}
                          onChange={(e) => setPlaybackSpeed(Number(e.target.value) as 1 | 2 | 4)}
                          className="h-8 px-2 rounded-md bg-elevated border border-line text-xs font-mono text-ink"
                        >
                          <option value={1}>1x</option>
                          <option value={2}>2x</option>
                          <option value={4}>4x</option>
                        </select>
                      </div>
                    </div>

                    <input
                      type="range"
                      aria-label="Scrub race lap"
                      min={1}
                      max={simResult.lapSnapshots.length}
                      value={scrubLap}
                      onChange={(e) => {
                        setIsPlaying(false);
                        setScrubLap(Number(e.target.value));
                      }}
                      className="w-full accent-[var(--team-accent)]"
                    />

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <CircuitReplayCanvas
                        circuit={simResult.circuit}
                        snapshot={activeSnapshot}
                        results={simResult.results}
                      />
                      <div className="bg-elevated/60 border border-line rounded-lg p-3.5 flex flex-col">
                        <div className="text-xs font-medium text-ink mb-2">
                          Live Timing Tower (Lap {scrubLap})
                        </div>
                        <div className="overflow-y-auto max-h-48 divide-y divide-line text-xs font-mono tabular-nums">
                          {activeSnapshot?.standings.slice(0, 12).map((st) => {
                            const drv = simResult.results.find((r) => r.slotId === st.slotId);
                            return (
                              <div
                                key={st.slotId}
                                className="py-1.5 flex items-center justify-between gap-2"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-5 text-subtle">P{st.position}</span>
                                  <span
                                    className="w-2 h-2 rounded-xs shrink-0"
                                    style={{ backgroundColor: drv?.carColor || '#e10600' }}
                                  />
                                  <span className="font-semibold text-ink">{st.code}</span>
                                  <span
                                    className={`text-[10px] font-bold ${COMPOUND_CLASS[st.compound] || 'text-muted'}`}
                                    title={`${st.compound} (${st.tyreAge} laps old)`}
                                  >
                                    {COMPOUND_TEXT[st.compound]}
                                  </span>
                                </div>
                                <span className="text-muted">
                                  {st.retired
                                    ? 'OUT'
                                    : st.position === 1
                                      ? 'Leader'
                                      : `+${st.gapToLeaderSec.toFixed(1)}s`}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Position Trace Chart */}
                  <div className="p-5 rounded-lg bg-surface border border-line">
                    <h3 className="text-sm font-semibold text-ink mb-2">
                      Lap-by-Lap Position Progression (Top 8)
                    </h3>
                    <LapPositionChart
                      lapSnapshots={simResult.lapSnapshots}
                      results={simResult.results}
                    />
                  </div>

                  {/* Race Control Log */}
                  <div className="p-5 rounded-lg bg-surface border border-line">
                    <h3 className="text-sm font-semibold text-ink mb-3">Race Control Event Log</h3>
                    <div className="max-h-52 overflow-y-auto divide-y divide-line text-xs">
                      {simResult.events.map((ev, idx) => (
                        <div key={idx} className="py-2 flex items-baseline gap-3">
                          <span className="font-mono tabular-nums text-subtle w-14 shrink-0">
                            Lap {String(ev.lap).padStart(2, '0')}
                          </span>
                          <span className="font-mono text-[11px] font-medium text-accent w-24 shrink-0">
                            {ev.type.replace('_', ' ')}
                          </span>
                          <span className="text-ink">{ev.message}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {resultTab === 'classification' && (
                /* Full Classification Table (up to 24 positions) */
                <div className="rounded-lg bg-surface border border-line overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-line flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">
                      Simulated Classification ({simResult.results.length} Cars)
                    </h3>
                    <span className="text-xs font-mono text-muted">
                      Monte Carlo 36-run Win & Podium %
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-line text-muted font-mono">
                          <th className="py-2.5 px-3 text-left font-medium">Pos</th>
                          <th className="py-2.5 px-2 text-right font-medium">Grid</th>
                          <th className="py-2.5 px-3 text-left font-medium">Driver (Era)</th>
                          <th className="py-2.5 px-3 text-left font-medium">Car Model</th>
                          <th className="py-2.5 px-3 text-left font-medium">Stints</th>
                          <th className="py-2.5 px-3 text-right font-medium">Gap / Status</th>
                          <th className="py-2.5 px-3 text-right font-medium">Best Lap</th>
                          <th className="py-2.5 px-3 text-right font-medium">Win %</th>
                          <th className="py-2.5 px-3 text-right font-medium">Pod %</th>
                          <th className="py-2.5 px-3 text-right font-medium">Pts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {simResult.results.map((r) => (
                          <tr key={r.slotId} className="hover:bg-elevated/50">
                            <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-ink">
                              {r.position}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono tabular-nums text-muted">
                              {r.gridPosition}
                              {r.positionChange !== 0 && (
                                <span
                                  className={`ml-1 text-[10px] ${
                                    r.positionChange > 0
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {r.positionChange > 0
                                    ? `+${r.positionChange}`
                                    : r.positionChange}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <button
                                type="button"
                                onClick={() => onSelectDriver(r.driverId)}
                                className="inline-flex items-center gap-2 font-medium text-ink hover:text-accent text-left cursor-pointer"
                              >
                                <span
                                  className="w-2 h-2 rounded-xs shrink-0"
                                  style={{ backgroundColor: r.carColor }}
                                />
                                <span>{r.driverName}</span>
                                <span className="font-mono text-[11px] text-subtle">
                                  ’{String(r.driverSeason).slice(-2)}
                                </span>
                              </button>
                            </td>
                            <td className="py-2.5 px-3 text-muted">{r.carModel}</td>
                            <td className="py-2.5 px-3 font-mono">
                              <span className="inline-flex items-center gap-1">
                                {r.stints.map((c, i) => (
                                  <span
                                    key={i}
                                    className={`font-semibold ${COMPOUND_CLASS[c] || 'text-muted'}`}
                                  >
                                    {COMPOUND_TEXT[c]}
                                    {i < r.stints.length - 1 ? '→' : ''}
                                  </span>
                                ))}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink">
                              {r.gapText}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                              {formatLapTime(r.bestLapSec)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink">
                              {r.winProbabilityPct.toFixed(1)}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                              {r.podiumProbabilityPct.toFixed(1)}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-ink">
                              {r.points > 0 ? r.points : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {resultTab === 'standings' && projectedStandings && (
                <div className="space-y-4">
                  {/* Projected Champion / Winner Summary Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {projectedStandings.drivers[0] && (
                      <div className="p-4 rounded-lg bg-surface border border-line">
                        <div className="text-xs font-mono text-muted">
                          {projectedStandings.mode === 'season'
                            ? `${upcoming?.season || 2026} Projected Drivers’ Champion`
                            : 'Race Winner · Drivers’ P1'}
                        </div>
                        <div className="flex items-center justify-between gap-3 mt-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: projectedStandings.drivers[0].carColor }}
                            />
                            <button
                              type="button"
                              onClick={() => onSelectDriver(projectedStandings.drivers[0].driverId)}
                              className="text-base font-display font-semibold text-ink hover:text-accent truncate cursor-pointer"
                            >
                              {projectedStandings.drivers[0].driverName}
                            </button>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <span className="text-base font-semibold text-ink">
                              {projectedStandings.drivers[0].finalPoints}
                            </span>
                            <span className="text-xs text-muted ml-1">pts</span>
                          </div>
                        </div>
                        <div className="text-xs text-muted font-mono tabular-nums mt-1">
                          {projectedStandings.drivers[0].constructorName} ·{' '}
                          {projectedStandings.drivers[0].finalWins} win
                          {projectedStandings.drivers[0].finalWins === 1 ? '' : 's'}
                          {projectedStandings.mode === 'season' &&
                            projectedStandings.drivers[0].racePoints > 0 &&
                            ` · +${projectedStandings.drivers[0].racePoints} this race`}
                        </div>
                      </div>
                    )}

                    {projectedStandings.constructors[0] && (
                      <div className="p-4 rounded-lg bg-surface border border-line">
                        <div className="text-xs font-mono text-muted">
                          {projectedStandings.mode === 'season'
                            ? `${upcoming?.season || 2026} Projected Constructors’ Champion`
                            : 'Top Scoring Constructor'}
                        </div>
                        <div className="flex items-center justify-between gap-3 mt-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{
                                backgroundColor: projectedStandings.constructors[0].carColor,
                              }}
                            />
                            <span className="text-base font-display font-semibold text-ink truncate">
                              {projectedStandings.constructors[0].constructorName}
                            </span>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <span className="text-base font-semibold text-ink">
                              {projectedStandings.constructors[0].finalPoints}
                            </span>
                            <span className="text-xs text-muted ml-1">pts</span>
                          </div>
                        </div>
                        <div className="text-xs text-muted font-mono tabular-nums mt-1">
                          {projectedStandings.constructors[0].finalWins} win
                          {projectedStandings.constructors[0].finalWins === 1 ? '' : 's'}
                          {projectedStandings.mode === 'season' &&
                            projectedStandings.constructors[0].racePoints > 0 &&
                            ` · +${projectedStandings.constructors[0].racePoints} this race`}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Final Standings Table Card */}
                  <div className="rounded-lg bg-surface border border-line overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-line flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-ink">
                          {projectedStandings.mode === 'season'
                            ? `Projected ${upcoming?.season || 2026} Final Championship Standings`
                            : `Final Standings · ${simResult.config.raceName}`}
                        </h3>
                        <p className="text-xs text-muted mt-0.5">
                          {projectedStandings.mode === 'season'
                            ? `Includes simulated Round ${upcoming?.race.round ?? ''} (${upcoming?.race.raceName || simResult.config.raceName}) points added to live season totals.`
                            : 'Final Drivers’ classification and aggregated Constructors’ points from this simulated race.'}
                        </p>
                      </div>

                      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-elevated border border-line">
                        <button
                          type="button"
                          onClick={() => setStandingsScope('drivers')}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            standingsScope === 'drivers'
                              ? 'bg-surface text-ink shadow-xs'
                              : 'text-muted hover:text-ink'
                          }`}
                        >
                          Drivers ({projectedStandings.drivers.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setStandingsScope('constructors')}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            standingsScope === 'constructors'
                              ? 'bg-surface text-ink shadow-xs'
                              : 'text-muted hover:text-ink'
                          }`}
                        >
                          Constructors ({projectedStandings.constructors.length})
                        </button>
                      </div>
                    </div>

                    {standingsScope === 'drivers' ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-line text-muted font-mono">
                              <th className="py-2.5 px-3 text-left font-medium">Pos</th>
                              <th className="py-2.5 px-2 text-right font-medium">
                                {projectedStandings.mode === 'season' ? 'Δ' : 'Grid Δ'}
                              </th>
                              <th className="py-2.5 px-3 text-left font-medium">Driver</th>
                              <th className="py-2.5 px-3 text-left font-medium">
                                {projectedStandings.mode === 'season' ? 'Constructor' : 'Car Model'}
                              </th>
                              {projectedStandings.mode === 'season' ? (
                                <>
                                  <th className="py-2.5 px-3 text-right font-medium">Race</th>
                                  <th className="py-2.5 px-3 text-right font-medium">Pre-Race</th>
                                  <th className="py-2.5 px-3 text-right font-medium">+Race</th>
                                  <th className="py-2.5 px-3 text-right font-medium">Final Pts</th>
                                  <th className="py-2.5 px-3 text-right font-medium">Gap</th>
                                  <th className="py-2.5 px-3 text-right font-medium">Wins</th>
                                </>
                              ) : (
                                <>
                                  <th className="py-2.5 px-3 text-right font-medium">
                                    Gap / Status
                                  </th>
                                  <th className="py-2.5 px-3 text-right font-medium">Final Pts</th>
                                  <th className="py-2.5 px-3 text-right font-medium">Wins</th>
                                </>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line">
                            {projectedStandings.drivers.map((d) => (
                              <tr key={`${d.driverId}-${d.finalPosition}`} className="hover:bg-elevated/50">
                                <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-ink">
                                  {d.finalPosition}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                                  {d.positionChange === 0 ? (
                                    <span className="text-subtle">—</span>
                                  ) : (
                                    <span
                                      className={
                                        d.positionChange > 0
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : 'text-rose-600 dark:text-rose-400'
                                      }
                                    >
                                      {d.positionChange > 0
                                        ? `+${d.positionChange}`
                                        : d.positionChange}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3">
                                  <button
                                    type="button"
                                    onClick={() => onSelectDriver(d.driverId)}
                                    className="inline-flex items-center gap-2 font-medium text-ink hover:text-accent text-left cursor-pointer"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-xs shrink-0"
                                      style={{ backgroundColor: d.carColor }}
                                    />
                                    <span>{d.driverName}</span>
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-muted">
                                  {projectedStandings.mode === 'season'
                                    ? d.constructorName
                                    : d.carModel || d.constructorName}
                                </td>
                                {projectedStandings.mode === 'season' ? (
                                  <>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                                      {d.racePosition ? `P${d.racePosition}` : 'DNP'}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                                      {d.prePoints}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                      {d.racePoints > 0 ? (
                                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                          +{d.racePoints}
                                        </span>
                                      ) : (
                                        <span className="text-subtle">0</span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-ink">
                                      {d.finalPoints}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                                      {d.gapToLeader === 0 ? 'Leader' : `-${d.gapToLeader}`}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink">
                                      {d.finalWins}
                                    </td>
                                  </>
                                ) : (
                                  <>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink">
                                      {d.raceStatus || '—'}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-ink">
                                      {d.finalPoints > 0 ? d.finalPoints : '—'}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink">
                                      {d.finalWins}
                                    </td>
                                  </>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-line text-muted font-mono">
                              <th className="py-2.5 px-3 text-left font-medium">Pos</th>
                              {projectedStandings.mode === 'season' && (
                                <th className="py-2.5 px-2 text-right font-medium">Δ</th>
                              )}
                              <th className="py-2.5 px-3 text-left font-medium">Constructor</th>
                              {projectedStandings.mode === 'season' && (
                                <>
                                  <th className="py-2.5 px-3 text-right font-medium">Pre-Race</th>
                                  <th className="py-2.5 px-3 text-right font-medium">+Race</th>
                                </>
                              )}
                              <th className="py-2.5 px-3 text-right font-medium">Final Pts</th>
                              <th className="py-2.5 px-3 text-right font-medium">Gap</th>
                              <th className="py-2.5 px-3 text-right font-medium">Wins</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line">
                            {projectedStandings.constructors.map((c) => (
                              <tr key={c.constructorId} className="hover:bg-elevated/50">
                                <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-ink">
                                  {c.finalPosition}
                                </td>
                                {projectedStandings.mode === 'season' && (
                                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                                    {c.positionChange === 0 ? (
                                      <span className="text-subtle">—</span>
                                    ) : (
                                      <span
                                        className={
                                          c.positionChange > 0
                                            ? 'text-emerald-600 dark:text-emerald-400'
                                            : 'text-rose-600 dark:text-rose-400'
                                        }
                                      >
                                        {c.positionChange > 0
                                          ? `+${c.positionChange}`
                                          : c.positionChange}
                                      </span>
                                    )}
                                  </td>
                                )}
                                <td className="py-2.5 px-3">
                                  <span className="inline-flex items-center gap-2 font-medium text-ink">
                                    <span
                                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                                      style={{ backgroundColor: c.carColor }}
                                    />
                                    <span>{c.constructorName}</span>
                                  </span>
                                </td>
                                {projectedStandings.mode === 'season' && (
                                  <>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                                      {c.prePoints}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                      {c.racePoints > 0 ? (
                                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                          +{c.racePoints}
                                        </span>
                                      ) : (
                                        <span className="text-subtle">0</span>
                                      )}
                                    </td>
                                  </>
                                )}
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-ink">
                                  {c.finalPoints}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted">
                                  {c.gapToLeader === 0 ? 'Leader' : `-${c.gapToLeader}`}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink">
                                  {c.finalWins}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
