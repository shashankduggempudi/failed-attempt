import type {
  CircuitProfile,
  ConstructorStanding,
  DriverStanding,
  ProjectedConstructorStanding,
  ProjectedDriverStanding,
  ProjectedFinalStandings,
  SimConfig,
  SimDriverEntry,
  SimDriverResult,
  SimEvent,
  SimLapSnapshot,
  SimResult,
  TyreCompound,
} from '../types/f1';
import { getCircuitProfile } from '../data/circuits';
import { getTeamPalette } from '../data/teamColors';
import { formatLapTime } from './paceEngine';

const F1_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

/**
 * Deterministic PRNG (Mulberry32) so simulations with the same seed are 100% reproducible.
 */
export function createSeededRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Approximate Gaussian noise using Box-Muller transform.
 */
function randNormal(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

interface InternalCarState {
  entry: SimDriverEntry;
  gridPosition: number;
  totalTimeSec: number;
  lapsCompleted: number;
  bestLapSec: number;
  lastLapSec: number;
  compound: TyreCompound;
  tyreAge: number;
  pitStops: number;
  stints: TyreCompound[];
  plannedPitLaps: number[];
  plannedNextCompounds: TyreCompound[];
  retired: boolean;
  status: string;
}

function getCompoundPaceOffset(compound: TyreCompound, weather: 'Dry' | 'Light Rain' | 'Heavy Rain'): number {
  if (weather === 'Dry') {
    switch (compound) {
      case 'SOFT':
        return -0.52;
      case 'MEDIUM':
        return 0.0;
      case 'HARD':
        return 0.44;
      case 'INTER':
        return 4.8;
      case 'WET':
        return 9.2;
    }
  }
  if (weather === 'Light Rain') {
    switch (compound) {
      case 'INTER':
        return 0.0;
      case 'WET':
        return 1.65;
      case 'SOFT':
      case 'MEDIUM':
      case 'HARD':
        return 7.4;
    }
  }
  // Heavy Rain
  switch (compound) {
    case 'WET':
      return 0.0;
    case 'INTER':
      return 2.6;
    default:
      return 12.5;
  }
}

function getCompoundDegPerLap(compound: TyreCompound): number {
  switch (compound) {
    case 'SOFT':
      return 0.095;
    case 'MEDIUM':
      return 0.056;
    case 'HARD':
      return 0.034;
    case 'INTER':
      return 0.052;
    case 'WET':
      return 0.04;
  }
}

function getLapWeather(config: SimConfig, lap: number): 'Dry' | 'Light Rain' | 'Heavy Rain' {
  if (config.weather === 'dry') return 'Dry';
  if (config.weather === 'light_rain') return 'Light Rain';
  if (config.weather === 'heavy_rain') return 'Heavy Rain';

  // Dynamic weather: dry -> light rain -> heavy rain -> drying
  const changeLap = config.rainChangeLap ?? Math.max(6, Math.round(config.laps * 0.38));
  const dryReturnLap = Math.min(config.laps - 4, changeLap + Math.max(10, Math.round(config.laps * 0.34)));
  if (lap < changeLap) return 'Dry';
  if (lap < changeLap + 5) return 'Light Rain';
  if (lap < dryReturnLap - 4) return 'Heavy Rain';
  if (lap < dryReturnLap) return 'Light Rain';
  return 'Dry';
}

function planDryStrategy(
  laps: number,
  circuit: CircuitProfile,
  tyreDegMult: number,
  rng: () => number
): { start: TyreCompound; pitLaps: number[]; nextCompounds: TyreCompound[] } {
  const effectiveDeg = circuit.tyreDegradation * tyreDegMult;
  const twoStop = effectiveDeg >= 0.72 || (effectiveDeg >= 0.56 && rng() > 0.45);
  if (twoStop && laps >= 30) {
    const p1 = Math.max(8, Math.round(laps * (0.28 + rng() * 0.08)));
    const p2 = Math.max(p1 + 10, Math.round(laps * (0.62 + rng() * 0.08)));
    const startSoft = rng() > 0.35;
    return {
      start: startSoft ? 'SOFT' : 'MEDIUM',
      pitLaps: [p1, p2],
      nextCompounds: startSoft ? ['MEDIUM', 'HARD'] : ['HARD', 'MEDIUM'],
    };
  }
  const p1 = Math.max(10, Math.round(laps * (0.40 + rng() * 0.14)));
  const startMed = rng() > 0.3;
  return {
    start: startMed ? 'MEDIUM' : 'SOFT',
    pitLaps: [p1],
    nextCompounds: [startMed ? 'HARD' : 'MEDIUM'],
  };
}

/**
 * Runs a single deterministic simulation of a Grand Prix with up to 24 drivers.
 */
function runSingleSimulation(
  config: SimConfig,
  circuit: CircuitProfile,
  seed: number,
  recordSnapshots: boolean
): {
  ordered: InternalCarState[];
  fastestLap: { driverName: string; code: string; lap: number; timeSec: number };
  lapSnapshots: SimLapSnapshot[];
  events: SimEvent[];
} {
  const rng = createSeededRng(seed);
  const entries = config.entries.slice(0, 24);
  const totalLaps = Math.max(5, Math.min(85, Math.round(config.laps || circuit.laps)));

  // Step 1: Determine starting grid (Qualifying sim vs Custom manual grid)
  let gridEntries: SimDriverEntry[];
  if (config.gridOrderMode === 'custom') {
    gridEntries = [...entries].sort(
      (a, b) => (a.gridPosition ?? 99) - (b.gridPosition ?? 99)
    );
  } else {
    const scored = entries.map((e) => {
      const carDelta = config.equalMachinery ? 0 : e.carPaceDelta;
      const wetFactor =
        config.weather === 'heavy_rain'
          ? e.wetSkillDelta * 1.1
          : config.weather === 'light_rain'
            ? e.wetSkillDelta * 0.65
            : 0;
      const noise = randNormal(rng) * (0.18 + (100 - e.consistency) * 0.003);
      return {
        entry: e,
        qualiTime: circuit.baseLapSec + e.driverPaceDelta + carDelta + wetFactor + noise,
      };
    });
    scored.sort((a, b) => a.qualiTime - b.qualiTime);
    gridEntries = scored.map((s) => s.entry);
  }

  const initialWeather = getLapWeather(config, 1);

  const states: InternalCarState[] = gridEntries.map((entry, idx) => {
    const gridPos = idx + 1;
    let startCompound: TyreCompound;
    let plannedPitLaps: number[] = [];
    let plannedNextCompounds: TyreCompound[] = [];

    if (initialWeather === 'Heavy Rain') {
      startCompound = 'WET';
      plannedPitLaps = totalLaps > 40 ? [Math.round(totalLaps * 0.5)] : [];
      plannedNextCompounds = plannedPitLaps.length ? ['WET'] : [];
    } else if (initialWeather === 'Light Rain') {
      startCompound = 'INTER';
      plannedPitLaps = totalLaps > 35 ? [Math.round(totalLaps * 0.48)] : [];
      plannedNextCompounds = plannedPitLaps.length ? ['INTER'] : [];
    } else {
      const strat = planDryStrategy(totalLaps, circuit, config.tyreDegMultiplier, rng);
      startCompound = strat.start;
      plannedPitLaps = strat.pitLaps;
      plannedNextCompounds = strat.nextCompounds;
    }

    return {
      entry,
      gridPosition: gridPos,
      totalTimeSec: (gridPos - 1) * 0.28, // Grid stagger off the line
      lapsCompleted: 0,
      bestLapSec: Number.POSITIVE_INFINITY,
      lastLapSec: circuit.baseLapSec,
      compound: startCompound,
      tyreAge: 0,
      pitStops: 0,
      stints: [startCompound],
      plannedPitLaps,
      plannedNextCompounds,
      retired: false,
      status: 'Finished',
    };
  });

  const events: SimEvent[] = [];
  const lapSnapshots: SimLapSnapshot[] = [];

  if (recordSnapshots) {
    events.push({
      lap: 1,
      type: 'START',
      message: `Lights out at ${circuit.name} (${entries.length} cars, ${initialWeather}, ${config.trackTempC}°C track).`,
    });
  }

  let fastestLap = {
    driverName: states[0]?.entry.driverName || '',
    code: states[0]?.entry.code || '',
    lap: 1,
    timeSec: Number.POSITIVE_INFINITY,
  };

  let prevWeather = initialWeather;
  let safetyCarLapsRemaining = 0;
  let safetyCarCount = 0;
  const maxSafetyCars = Math.min(3, Math.round(config.safetyCarProbMultiplier * 1.5 + 0.5));
  const perLapScProb =
    ((circuit.safetyCarBaseProb * config.safetyCarProbMultiplier) / Math.max(20, totalLaps)) * 0.85;

  for (let lap = 1; lap <= totalLaps; lap++) {
    const weather = getLapWeather(config, lap);
    if (recordSnapshots && weather !== prevWeather) {
      events.push({
        lap,
        type: 'WEATHER',
        message: `Track conditions shifted from ${prevWeather} to ${weather}.`,
      });
    }
    prevWeather = weather;

    // Trigger safety car chance
    if (
      safetyCarLapsRemaining === 0 &&
      lap >= 3 &&
      lap <= totalLaps - 4 &&
      safetyCarCount < maxSafetyCars
    ) {
      const rainBoost = weather === 'Heavy Rain' ? 1.8 : weather === 'Light Rain' ? 1.35 : 1.0;
      if (rng() < perLapScProb * rainBoost) {
        safetyCarLapsRemaining = 3;
        safetyCarCount += 1;
        if (recordSnapshots) {
          events.push({
            lap,
            type: 'SAFETY_CAR',
            message: `Safety Car deployed on Lap ${lap} — field bunching up.`,
          });
        }
      }
    }

    const isSafetyCar = safetyCarLapsRemaining > 0;
    const fuelEffect = (totalLaps - lap) * 0.032; // Lighter car = faster laps later
    const tempEffect = (config.trackTempC - 30) * 0.012;

    // Sort current order and snapshot pre-lap cumulative times before processing this lap
    const activeBefore = states
      .filter((s) => !s.retired)
      .sort((a, b) => a.totalTimeSec - b.totalTimeSec);
    const prevTotalTimeBySlot = new Map(activeBefore.map((s) => [s.entry.slotId, s.totalTimeSec]));
    const prevLeaderId = activeBefore[0]?.entry.slotId;

    for (let rankIdx = 0; rankIdx < activeBefore.length; rankIdx++) {
      const car = activeBefore[rankIdx];

      // Reliability / DNF check (scaled so ~88-96% of grid finishes in modern era)
      const rel = Math.max(40, Math.min(99.5, car.entry.carReliability));
      const baseFailPerRace = (100 - rel) / 100;
      const failPerLap = baseFailPerRace / Math.max(25, totalLaps);
      if (lap > 1 && rng() < failPerLap) {
        car.retired = true;
        const reasons = ['Power Unit', 'Hydraulics', 'Gearbox', 'Suspension', 'Brakes'];
        const reason = reasons[Math.floor(rng() * reasons.length)];
        car.status = `DNF (${reason} · Lap ${lap})`;
        if (recordSnapshots) {
          events.push({
            lap,
            type: 'DNF',
            driverCode: car.entry.code,
            message: `${car.entry.driverName} retired on Lap ${lap} (${reason}).`,
          });
        }
        continue;
      }

      // Decide pit stop (weather mismatch OR planned strategy OR opportunistic SC stop)
      let pitThisLap = false;
      let nextCompound: TyreCompound = car.compound;

      const wrongTyreForWeather =
        (weather === 'Dry' && (car.compound === 'INTER' || car.compound === 'WET')) ||
        (weather === 'Light Rain' && car.compound !== 'INTER') ||
        (weather === 'Heavy Rain' && car.compound !== 'WET');

      const plannedIdx = car.plannedPitLaps.indexOf(lap);
      if (wrongTyreForWeather && lap < totalLaps) {
        pitThisLap = true;
        nextCompound =
          weather === 'Heavy Rain'
            ? 'WET'
            : weather === 'Light Rain'
              ? 'INTER'
              : totalLaps - lap <= 18
                ? 'SOFT'
                : 'MEDIUM';
      } else if (
        plannedIdx !== -1 &&
        lap < totalLaps - 2 &&
        weather === 'Dry'
      ) {
        pitThisLap = true;
        nextCompound =
          car.plannedNextCompounds[plannedIdx] ||
          (car.compound === 'SOFT'
            ? 'MEDIUM'
            : car.compound === 'MEDIUM'
              ? 'HARD'
              : 'MEDIUM');
      } else if (
        isSafetyCar &&
        car.tyreAge >= 12 &&
        lap < totalLaps - 5 &&
        weather === 'Dry' &&
        car.pitStops < 2 &&
        rng() < 0.55
      ) {
        pitThisLap = true;
        nextCompound = car.compound === 'HARD' ? 'MEDIUM' : 'HARD';
        car.plannedPitLaps = car.plannedPitLaps.filter((p) => p > lap + 14);
      }

      // Compute lap time
      const carDelta = config.equalMachinery ? 0 : car.entry.carPaceDelta;
      const wetDelta =
        weather === 'Heavy Rain'
          ? 9.2 + car.entry.wetSkillDelta * 1.15
          : weather === 'Light Rain'
            ? 4.6 + car.entry.wetSkillDelta * 0.65
            : 0;

      const tyrePresFactor = 1.28 - (car.entry.carTyrePreservation / 100) * 0.52;
      const degPerLap =
        getCompoundDegPerLap(car.compound) *
        circuit.tyreDegradation *
        config.tyreDegMultiplier *
        tyrePresFactor;
      const cliffPenalty = car.tyreAge > 24 ? (car.tyreAge - 24) * 0.11 : 0;
      const tyreDegPenalty = car.tyreAge * degPerLap + cliffPenalty;

      const compoundOffset = getCompoundPaceOffset(car.compound, weather);
      const lap1Penalty = lap === 1 ? 3.2 + (car.gridPosition - 1) * 0.18 : 0;
      const consistencySpread = 0.14 + ((100 - car.entry.consistency) / 100) * 0.28;
      const lapNoise = randNormal(rng) * consistencySpread;

      let lapTime =
        circuit.baseLapSec +
        car.entry.driverPaceDelta +
        carDelta +
        wetDelta +
        fuelEffect +
        tempEffect +
        compoundOffset +
        tyreDegPenalty +
        lap1Penalty +
        lapNoise;

      // Dirty air / overtaking friction when entering the lap within 1.1s behind a non-retired car ahead
      if (!isSafetyCar && rankIdx > 0) {
        const carAhead = activeBefore[rankIdx - 1];
        if (!carAhead.retired) {
          const prevSelf = prevTotalTimeBySlot.get(car.entry.slotId) ?? car.totalTimeSec;
          const prevAhead = prevTotalTimeBySlot.get(carAhead.entry.slotId) ?? carAhead.totalTimeSec;
          const gapBefore = prevSelf - prevAhead;
          if (gapBefore >= 0 && gapBefore < 1.1 && lapTime < carAhead.lastLapSec) {
            const paceAdv = carAhead.lastLapSec - lapTime;
            const requiredAdv = 0.22 + circuit.overtakingDifficulty * 0.95;
            if (paceAdv < requiredAdv) {
              // Held up behind slower car
              lapTime = carAhead.lastLapSec + 0.08 + rng() * 0.15;
            }
          }
        }
      }

      if (isSafetyCar) {
        lapTime = circuit.baseLapSec * 1.32;
      }

      if (pitThisLap) {
        const scDiscount = isSafetyCar ? 0.56 : 1.0;
        lapTime += circuit.pitLossSec * scDiscount + (rng() - 0.5) * 0.9;
        car.pitStops += 1;
        car.compound = nextCompound;
        car.tyreAge = 0;
        car.stints.push(nextCompound);
        if (recordSnapshots && rankIdx < 8) {
          events.push({
            lap,
            type: 'PIT',
            driverCode: car.entry.code,
            message: `${car.entry.driverName} pitted on Lap ${lap} for ${nextCompound} tyres.`,
          });
        }
      } else {
        car.tyreAge += 1;
      }

      car.lastLapSec = lapTime;
      car.totalTimeSec += lapTime;
      car.lapsCompleted = lap;

      if (!isSafetyCar && !pitThisLap && lap > 1 && lapTime < car.bestLapSec) {
        car.bestLapSec = lapTime;
        if (lapTime < fastestLap.timeSec) {
          fastestLap = {
            driverName: car.entry.driverName,
            code: car.entry.code,
            lap,
            timeSec: lapTime,
          };
        }
      }
    }

    // Bunch up gaps under safety car
    if (isSafetyCar) {
      const running = states
        .filter((s) => !s.retired)
        .sort((a, b) => a.totalTimeSec - b.totalTimeSec);
      if (running.length > 1) {
        const leaderT = running[0].totalTimeSec;
        for (let i = 1; i < running.length; i++) {
          const maxGap = i * 0.72;
          if (running[i].totalTimeSec - leaderT > maxGap) {
            running[i].totalTimeSec = leaderT + maxGap + rng() * 0.12;
          }
        }
      }
      safetyCarLapsRemaining -= 1;
    }

    const activeAfter = states
      .filter((s) => !s.retired)
      .sort((a, b) => a.totalTimeSec - b.totalTimeSec);

    if (
      recordSnapshots &&
      lap > 1 &&
      activeAfter[0] &&
      prevLeaderId &&
      activeAfter[0].entry.slotId !== prevLeaderId
    ) {
      events.push({
        lap,
        type: 'OVERTAKE',
        driverCode: activeAfter[0].entry.code,
        message: `${activeAfter[0].entry.driverName} takes the race lead on Lap ${lap}.`,
      });
    }

    if (recordSnapshots) {
      const sortedAll = [...states].sort((a, b) => {
        if (a.retired !== b.retired) return a.retired ? 1 : -1;
        if (a.lapsCompleted !== b.lapsCompleted) return b.lapsCompleted - a.lapsCompleted;
        return a.totalTimeSec - b.totalTimeSec;
      });
      const leaderTime = sortedAll[0]?.totalTimeSec ?? 0;

      lapSnapshots.push({
        lap,
        weather,
        safetyCar: isSafetyCar,
        standings: sortedAll.map((s, idx) => ({
          slotId: s.entry.slotId,
          code: s.entry.code,
          position: idx + 1,
          gapToLeaderSec: s.retired ? 9999 : Number((s.totalTimeSec - leaderTime).toFixed(3)),
          lastLapSec: Number(s.lastLapSec.toFixed(3)),
          compound: s.compound,
          tyreAge: s.tyreAge,
          pits: s.pitStops,
          retired: s.retired,
        })),
      });
    }
  }

  const ordered = [...states].sort((a, b) => {
    if (a.retired !== b.retired) return a.retired ? 1 : -1;
    if (a.lapsCompleted !== b.lapsCompleted) return b.lapsCompleted - a.lapsCompleted;
    return a.totalTimeSec - b.totalTimeSec;
  });

  if (recordSnapshots && ordered[0]) {
    events.push({
      lap: totalLaps,
      type: 'FASTEST_LAP',
      driverCode: fastestLap.code,
      message: `Fastest lap: ${fastestLap.driverName} (${formatLapTime(fastestLap.timeSec)} on Lap ${fastestLap.lap}).`,
    });
    events.push({
      lap: totalLaps,
      type: 'FINISH',
      driverCode: ordered[0].entry.code,
      message: `Checkered flag! ${ordered[0].entry.driverName} (${ordered[0].entry.carModel}) wins ${config.raceName}.`,
    });
  }

  return { ordered, fastestLap, lapSnapshots, events };
}

/**
 * Full F1 Race Simulator entry point: runs primary lap-by-lap simulation + Monte Carlo
 * win/podium probability ensemble across 36 deterministic trials.
 */
export function simulateRace(config: SimConfig): SimResult {
  const circuit = getCircuitProfile(config.circuitId, config.raceName);
  const clampedEntries = config.entries.slice(0, 24);
  const normalizedConfig: SimConfig = {
    ...config,
    laps: Math.max(5, Math.min(85, Math.round(config.laps || circuit.laps))),
    entries: clampedEntries,
  };

  const primary = runSingleSimulation(normalizedConfig, circuit, normalizedConfig.seed, true);

  // Fast Monte Carlo probability ensemble (36 total trials including primary draw)
  const trials = 36;
  const winCounts = new Map<string, number>();
  const podiumCounts = new Map<string, number>();

  const recordOutcome = (ordered: InternalCarState[]) => {
    const w = ordered[0];
    if (w && !w.retired) {
      winCounts.set(w.entry.slotId, (winCounts.get(w.entry.slotId) || 0) + 1);
    }
    for (let p = 0; p < Math.min(3, ordered.length); p++) {
      const dr = ordered[p];
      if (dr && !dr.retired) {
        podiumCounts.set(dr.entry.slotId, (podiumCounts.get(dr.entry.slotId) || 0) + 1);
      }
    }
  };

  recordOutcome(primary.ordered);
  for (let t = 0; t < trials - 1; t++) {
    const trialSeed = normalizedConfig.seed + (t + 1) * 7919;
    const trial = runSingleSimulation(normalizedConfig, circuit, trialSeed, false);
    recordOutcome(trial.ordered);
  }

  const leaderTime = primary.ordered[0]?.totalTimeSec || 0;
  const results: SimDriverResult[] = primary.ordered.map((car, idx) => {
    const pos = idx + 1;
    const gapSec = car.totalTimeSec - leaderTime;
    let gapText = 'Winner';
    if (car.retired) {
      gapText = car.status;
    } else if (pos > 1) {
      const lapsDown = Math.floor(gapSec / circuit.baseLapSec);
      gapText = lapsDown >= 1 ? `+${lapsDown} Lap${lapsDown > 1 ? 's' : ''}` : `+${gapSec.toFixed(3)}s`;
    }

    const basePts = !car.retired && pos <= F1_POINTS.length ? F1_POINTS[pos - 1] : 0;

    return {
      slotId: car.entry.slotId,
      position: pos,
      gridPosition: car.gridPosition,
      positionChange: car.gridPosition - pos,
      driverId: car.entry.driverId,
      driverName: car.entry.driverName,
      code: car.entry.code,
      driverSeason: car.entry.driverSeason,
      constructorId: car.entry.constructorId,
      constructorName: car.entry.constructorName,
      carModel: car.entry.carModel,
      carSeason: car.entry.carSeason,
      carColor: car.entry.carColor,
      lapsCompleted: car.lapsCompleted,
      totalTimeSec: Number(car.totalTimeSec.toFixed(3)),
      gapText,
      bestLapSec: Number.isFinite(car.bestLapSec) ? Number(car.bestLapSec.toFixed(3)) : circuit.baseLapSec,
      avgLapSec:
        car.lapsCompleted > 0
          ? Number((car.totalTimeSec / car.lapsCompleted).toFixed(3))
          : circuit.baseLapSec,
      pitStops: car.pitStops,
      stints: car.stints,
      status: car.status,
      points: basePts,
      winProbabilityPct: Number((((winCounts.get(car.entry.slotId) || 0) / trials) * 100).toFixed(1)),
      podiumProbabilityPct: Number((((podiumCounts.get(car.entry.slotId) || 0) / trials) * 100).toFixed(1)),
    };
  });

  return {
    config: normalizedConfig,
    circuit,
    results,
    fastestLap: {
      ...primary.fastestLap,
      timeSec: Number.isFinite(primary.fastestLap.timeSec)
        ? Number(primary.fastestLap.timeSec.toFixed(3))
        : circuit.baseLapSec,
    },
    lapSnapshots: primary.lapSnapshots,
    events: primary.events,
  };
}

/**
 * Computes final Drivers' and Constructors' Championship standings after a simulated race.
 * - When `preSeasonDrivers` / `preSeasonConstructors` are supplied (Upcoming Race mode),
 *   simulated race points and wins are added onto current live season standings.
 * - When omitted (Custom Race mode), final standings are derived directly from the race result,
 *   aggregating points and wins across constructors.
 */
export function computeProjectedFinalStandings(
  simResult: SimResult,
  preSeasonDrivers?: DriverStanding[],
  preSeasonConstructors?: ConstructorStanding[]
): ProjectedFinalStandings {
  const hasSeasonContext = Boolean(preSeasonDrivers && preSeasonDrivers.length > 0);

  if (!hasSeasonContext) {
    const topDriverPts = simResult.results[0]?.points ?? 0;
    const drivers: ProjectedDriverStanding[] = simResult.results.map((r) => ({
      finalPosition: r.position,
      prePosition: r.gridPosition,
      positionChange: r.positionChange,
      driverId: r.driverId,
      driverName: r.driverName,
      code: r.code,
      constructorId: r.constructorId,
      constructorName: r.constructorName,
      carModel: r.carModel,
      carColor: r.carColor,
      prePoints: 0,
      racePoints: r.points,
      finalPoints: r.points,
      preWins: 0,
      finalWins: r.position === 1 && r.status === 'Finished' ? 1 : 0,
      racePosition: r.position,
      raceStatus: r.gapText,
      gapToLeader: topDriverPts - r.points,
    }));

    const teamMap = new Map<
      string,
      {
        constructorId: string;
        constructorName: string;
        carColor: string;
        points: number;
        wins: number;
        bestPos: number;
      }
    >();

    for (const r of simResult.results) {
      const existing = teamMap.get(r.constructorId);
      const isWin = r.position === 1 && r.status === 'Finished' ? 1 : 0;
      if (existing) {
        existing.points += r.points;
        existing.wins += isWin;
        existing.bestPos = Math.min(existing.bestPos, r.position);
      } else {
        teamMap.set(r.constructorId, {
          constructorId: r.constructorId,
          constructorName: r.constructorName,
          carColor: r.carColor,
          points: r.points,
          wins: isWin,
          bestPos: r.position,
        });
      }
    }

    const sortedTeams = Array.from(teamMap.values()).sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return a.bestPos - b.bestPos;
    });
    const topTeamPts = sortedTeams[0]?.points ?? 0;

    const constructors: ProjectedConstructorStanding[] = sortedTeams.map((t, idx) => ({
      finalPosition: idx + 1,
      prePosition: idx + 1,
      positionChange: 0,
      constructorId: t.constructorId,
      constructorName: t.constructorName,
      carColor: t.carColor,
      prePoints: 0,
      racePoints: t.points,
      finalPoints: t.points,
      preWins: 0,
      finalWins: t.wins,
      gapToLeader: topTeamPts - t.points,
    }));

    return {
      mode: 'race',
      drivers,
      constructors,
    };
  }

  // Season Championship Projection Mode
  const simByDriver = new Map<string, SimDriverResult>();
  for (const r of simResult.results) {
    const prev = simByDriver.get(r.driverId);
    if (!prev || r.position < prev.position) {
      simByDriver.set(r.driverId, r);
    }
  }

  const seenDrivers = new Set<string>();
  const rawDrivers: Array<Omit<ProjectedDriverStanding, 'finalPosition' | 'positionChange' | 'gapToLeader'>> = [];

  for (const ds of preSeasonDrivers!) {
    seenDrivers.add(ds.driver.driverId);
    const sim = simByDriver.get(ds.driver.driverId);
    const fallbackTeam = ds.constructors[ds.constructors.length - 1];
    const constructorId = sim?.constructorId || fallbackTeam?.constructorId || 'ferrari';
    const constructorName = sim?.constructorName || fallbackTeam?.name || 'Constructor';
    const carColor = sim?.carColor || fallbackTeam?.color?.accent || getTeamPalette(constructorId, constructorName).accent;
    const racePoints = sim?.points ?? 0;
    const raceWin = sim && sim.position === 1 && sim.status === 'Finished' ? 1 : 0;

    rawDrivers.push({
      prePosition: ds.position,
      driverId: ds.driver.driverId,
      driverName: ds.driver.fullName,
      code: sim?.code || ds.driver.code || ds.driver.familyName.slice(0, 3).toUpperCase(),
      constructorId,
      constructorName,
      carModel: sim?.carModel,
      carColor,
      prePoints: ds.points,
      racePoints,
      finalPoints: ds.points + racePoints,
      preWins: ds.wins,
      finalWins: ds.wins + raceWin,
      racePosition: sim?.position,
      raceStatus: sim?.gapText,
    });
  }

  let extraDriverPos = preSeasonDrivers!.length;
  for (const r of simResult.results) {
    if (seenDrivers.has(r.driverId)) continue;
    seenDrivers.add(r.driverId);
    extraDriverPos += 1;
    const raceWin = r.position === 1 && r.status === 'Finished' ? 1 : 0;
    rawDrivers.push({
      prePosition: extraDriverPos,
      driverId: r.driverId,
      driverName: r.driverName,
      code: r.code,
      constructorId: r.constructorId,
      constructorName: r.constructorName,
      carModel: r.carModel,
      carColor: r.carColor,
      prePoints: 0,
      racePoints: r.points,
      finalPoints: r.points,
      preWins: 0,
      finalWins: raceWin,
      racePosition: r.position,
      raceStatus: r.gapText,
    });
  }

  rawDrivers.sort((a, b) => {
    if (b.finalPoints !== a.finalPoints) return b.finalPoints - a.finalPoints;
    if (b.finalWins !== a.finalWins) return b.finalWins - a.finalWins;
    if ((a.racePosition ?? 99) !== (b.racePosition ?? 99)) {
      return (a.racePosition ?? 99) - (b.racePosition ?? 99);
    }
    return a.prePosition - b.prePosition;
  });

  const leaderDriverPts = rawDrivers[0]?.finalPoints ?? 0;
  const drivers: ProjectedDriverStanding[] = rawDrivers.map((d, idx) => {
    const finalPosition = idx + 1;
    return {
      ...d,
      finalPosition,
      positionChange: d.prePosition - finalPosition,
      gapToLeader: leaderDriverPts - d.finalPoints,
    };
  });

  // Constructors' Championship Projection
  const raceTeamStats = new Map<
    string,
    { points: number; wins: number; name: string; color: string }
  >();
  for (const r of simResult.results) {
    const cur = raceTeamStats.get(r.constructorId);
    const isWin = r.position === 1 && r.status === 'Finished' ? 1 : 0;
    if (cur) {
      cur.points += r.points;
      cur.wins += isWin;
    } else {
      raceTeamStats.set(r.constructorId, {
        points: r.points,
        wins: isWin,
        name: r.constructorName,
        color: r.carColor,
      });
    }
  }

  const seenTeams = new Set<string>();
  const rawTeams: Array<Omit<ProjectedConstructorStanding, 'finalPosition' | 'positionChange' | 'gapToLeader'>> = [];

  for (const cs of preSeasonConstructors ?? []) {
    seenTeams.add(cs.constructor.constructorId);
    const race = raceTeamStats.get(cs.constructor.constructorId);
    const racePoints = race?.points ?? 0;
    const raceWins = race?.wins ?? 0;
    rawTeams.push({
      prePosition: cs.position,
      constructorId: cs.constructor.constructorId,
      constructorName: cs.constructor.name,
      carColor:
        race?.color ||
        cs.constructor.color?.accent ||
        getTeamPalette(cs.constructor.constructorId, cs.constructor.name).accent,
      prePoints: cs.points,
      racePoints,
      finalPoints: cs.points + racePoints,
      preWins: cs.wins,
      finalWins: cs.wins + raceWins,
    });
  }

  let extraTeamPos = (preSeasonConstructors ?? []).length;
  for (const [constructorId, stats] of raceTeamStats.entries()) {
    if (seenTeams.has(constructorId)) continue;
    extraTeamPos += 1;
    rawTeams.push({
      prePosition: extraTeamPos,
      constructorId,
      constructorName: stats.name,
      carColor: stats.color,
      prePoints: 0,
      racePoints: stats.points,
      finalPoints: stats.points,
      preWins: 0,
      finalWins: stats.wins,
    });
  }

  rawTeams.sort((a, b) => {
    if (b.finalPoints !== a.finalPoints) return b.finalPoints - a.finalPoints;
    if (b.finalWins !== a.finalWins) return b.finalWins - a.finalWins;
    return a.prePosition - b.prePosition;
  });

  const leaderTeamPts = rawTeams[0]?.finalPoints ?? 0;
  const constructors: ProjectedConstructorStanding[] = rawTeams.map((t, idx) => {
    const finalPosition = idx + 1;
    return {
      ...t,
      finalPosition,
      positionChange: t.prePosition - finalPosition,
      gapToLeader: leaderTeamPts - t.finalPoints,
    };
  });

  return {
    mode: 'season',
    drivers,
    constructors,
  };
}
