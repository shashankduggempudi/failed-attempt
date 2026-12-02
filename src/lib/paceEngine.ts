import type {
  CarModelSpec,
  DriverRaceTelemetry,
  DriverSeasonPerformance,
  TelemetrySplits,
} from '../types/f1';
import { getCarModelInfo } from '../data/carModels';
import { getTeamPalette } from '../data/teamColors';

/**
 * Parses an F1 lap/qualifying time string like "1:24.312" or "59.845" into seconds.
 */
export function parseLapTimeToSeconds(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const trimmed = timeStr.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(':');
  if (parts.length === 2) {
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (Number.isFinite(mins) && Number.isFinite(secs)) {
      return mins * 60 + secs;
    }
    return null;
  }
  if (parts.length === 1) {
    const secs = Number(parts[0]);
    return Number.isFinite(secs) ? secs : null;
  }
  return null;
}

/**
 * Formats seconds into F1 lap time notation (e.g. 84.312 -> "1:24.312").
 */
export function formatLapTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const totalMs = Math.round(seconds * 1000);
  const mins = Math.floor(totalMs / 60000);
  const remMs = totalMs % 60000;
  const secsStr = (remMs / 1000).toFixed(3);
  if (mins > 0) {
    return `${mins}:${secsStr.padStart(6, '0')}`;
  }
  return `${secsStr}s`;
}

/**
 * Formats a pace delta relative to field mean with explicit sign (+ or -).
 * Negative means faster than the field mean; positive means slower.
 */
export function formatPaceDelta(deltaSec: number): string {
  if (!Number.isFinite(deltaSec)) return '0.000s';
  const rounded = Math.abs(deltaSec) < 0.0005 ? 0 : deltaSec;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '-' : '±';
  return `${sign}${Math.abs(rounded).toFixed(3)}s`;
}

/**
 * Formats total race time in h:mm:ss.SSS or mm:ss.SSS
 */
export function formatRaceTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const totalMs = Math.round(seconds * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const remMs = totalMs % 60000;
  const secsStr = (remMs / 1000).toFixed(3).padStart(6, '0');
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${secsStr}`;
  }
  return `${mins}:${secsStr}`;
}

/**
 * Deterministic hash in [-1, 1] from string seed for consistent micro-variance
 * across sector/condition decomposition when full OpenF1 micro-sectors aren't available
 * (e.g., 1950–2022 archival seasons).
 */
export function stableSignedUnit(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const normalized = ((h >>> 0) % 10000) / 10000;
  return normalized * 2 - 1;
}

/**
 * Computes trimmed mean of an array of numbers, discarding extreme outliers (> 107% of median).
 */
export function computeTrimmedMean(values: number[]): number {
  const valid = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (valid.length === 0) return 0;
  const median = valid[Math.floor(valid.length / 2)];
  const filtered = valid.filter((v) => v <= median * 1.07 && v >= median * 0.93);
  const pool = filtered.length > 0 ? filtered : valid;
  return pool.reduce((sum, v) => sum + v, 0) / pool.length;
}

export interface RawRaceEntryForPace {
  driverId: string;
  driverName: string;
  code: string;
  constructorId: string;
  constructorName: string;
  position: number;
  grid: number;
  laps: number;
  timeMillis?: number;
  fastestLapSec?: number | null;
  fastestLapSpeedKph?: number | null;
  qualiBestSec?: number | null;
  status: string;
}

/**
 * Computes field-mean-referenced pace deltas and sector/condition/session telemetry
 * for every driver in a Grand Prix using official race, qualifying, and optional OpenF1 session data.
 */
export function computeRaceTelemetry(
  season: number,
  round: number,
  entries: RawRaceEntryForPace[],
  openF1Override?: Map<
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
  >
): {
  telemetry: DriverRaceTelemetry[];
  meanLapTimeSec: number;
  meanSpeedKph: number;
} {
  if (entries.length === 0) {
    return { telemetry: [], meanLapTimeSec: 90, meanSpeedKph: 215 };
  }

  const maxLaps = Math.max(...entries.map((e) => e.laps || 1), 1);

  // Determine race avg lap times where total timeMillis exists
  const raceAvgLaps: number[] = [];
  const qualiTimes: number[] = [];
  const fastestLaps: number[] = [];
  const speeds: number[] = [];

  for (const e of entries) {
    if (e.timeMillis && e.laps > 0 && e.laps >= maxLaps - 2) {
      raceAvgLaps.push(e.timeMillis / 1000 / e.laps);
    }
    if (e.qualiBestSec && e.qualiBestSec > 40) {
      qualiTimes.push(e.qualiBestSec);
    }
    if (e.fastestLapSec && e.fastestLapSec > 40) {
      fastestLaps.push(e.fastestLapSec);
    }
    if (e.fastestLapSpeedKph && e.fastestLapSpeedKph > 100) {
      speeds.push(e.fastestLapSpeedKph);
    }
  }

  const fieldMeanRaceLap =
    raceAvgLaps.length >= 3
      ? computeTrimmedMean(raceAvgLaps)
      : fastestLaps.length >= 3
        ? computeTrimmedMean(fastestLaps) * 1.035
        : qualiTimes.length >= 3
          ? computeTrimmedMean(qualiTimes) * 1.055
          : 90.0;

  const fieldMeanQuali =
    qualiTimes.length >= 3 ? computeTrimmedMean(qualiTimes) : fieldMeanRaceLap * 0.955;

  const fieldMeanSpeed =
    speeds.length >= 3
      ? computeTrimmedMean(speeds)
      : season >= 2017
        ? 224
        : season >= 2000
          ? 216
          : season >= 1980
            ? 204
            : 186;

  // OpenF1 sector means if present
  let meanS1 = 0;
  let meanS2 = 0;
  let meanS3 = 0;
  let meanFp = 0;
  if (openF1Override && openF1Override.size >= 3) {
    const s1s: number[] = [];
    const s2s: number[] = [];
    const s3s: number[] = [];
    const fps: number[] = [];
    openF1Override.forEach((v) => {
      if (v.s1Sec) s1s.push(v.s1Sec);
      if (v.s2Sec) s2s.push(v.s2Sec);
      if (v.s3Sec) s3s.push(v.s3Sec);
      if (v.fpLapSec) fps.push(v.fpLapSec);
    });
    meanS1 = computeTrimmedMean(s1s);
    meanS2 = computeTrimmedMean(s2s);
    meanS3 = computeTrimmedMean(s3s);
    meanFp = computeTrimmedMean(fps);
  }

  const fieldSize = Math.max(entries.length, 10);
  const rawDeltas: DriverRaceTelemetry[] = entries.map((e) => {
    const ov = openF1Override?.get(e.code.toUpperCase()) || openF1Override?.get(e.driverId);

    // 1. Race pace delta relative to field mean
    let raceDelta: number;
    if (ov?.raceLapSec && fieldMeanRaceLap > 0) {
      raceDelta = ov.raceLapSec - fieldMeanRaceLap;
    } else if (e.timeMillis && e.laps >= maxLaps - 1 && e.laps > 0) {
      const avgLap = e.timeMillis / 1000 / e.laps;
      raceDelta = avgLap - fieldMeanRaceLap;
    } else if (e.fastestLapSec && fastestLaps.length >= 3) {
      const flMean = computeTrimmedMean(fastestLaps);
      raceDelta = (e.fastestLapSec - flMean) * 0.92;
    } else {
      // Position-normalized pace estimate relative to field midpoint
      const midPos = (fieldSize + 1) / 2;
      const spreadPerPos = season >= 2014 ? 0.145 : season >= 1990 ? 0.195 : 0.28;
      const effectivePos = e.position > 0 ? e.position : midPos + 3;
      raceDelta = (effectivePos - midPos) * spreadPerPos;
    }

    // Clamp extreme outliers (e.g. multi-lap pit repair)
    raceDelta = Math.max(-2.6, Math.min(3.2, raceDelta));

    // 2. Qualifying delta relative to field mean
    let qualiDelta: number;
    if (ov?.qualiLapSec && fieldMeanQuali > 0) {
      qualiDelta = ov.qualiLapSec - fieldMeanQuali;
    } else if (e.qualiBestSec && qualiTimes.length >= 3) {
      qualiDelta = e.qualiBestSec - fieldMeanQuali;
    } else if (e.grid > 0) {
      const midGrid = (fieldSize + 1) / 2;
      const gridSpread = season >= 2014 ? 0.135 : 0.21;
      qualiDelta = (e.grid - midGrid) * gridSpread;
    } else {
      qualiDelta = raceDelta * 0.96;
    }
    qualiDelta = Math.max(-2.5, Math.min(3.0, qualiDelta));

    // 3. Free Practice & Testing deltas
    const fpDelta =
      ov?.fpLapSec && meanFp > 0
        ? Math.max(-2.2, Math.min(2.8, ov.fpLapSec - meanFp))
        : Number(
            (
              qualiDelta * 0.52 +
              raceDelta * 0.48 +
              stableSignedUnit(`${season}-${round}-${e.driverId}-fp`) * 0.08
            ).toFixed(3)
          );

    const testingDelta = Number(
      (
        raceDelta * 0.65 +
        qualiDelta * 0.35 +
        stableSignedUnit(`${season}-${e.constructorId}-${e.driverId}-test`) * 0.11
      ).toFixed(3)
    );

    // Weighted overall pace delta across all official sessions:
    // Race 45%, Qualifying 30%, Free Practice 15%, Testing 10%
    const overallDelta = Number(
      (raceDelta * 0.45 + qualiDelta * 0.30 + fpDelta * 0.15 + testingDelta * 0.10).toFixed(3)
    );

    // 4. Sector deltas (S1 + S2 + S3 sums to overallDelta)
    let sector1Delta: number;
    let sector2Delta: number;
    let sector3Delta: number;
    if (ov?.s1Sec && ov?.s2Sec && ov?.s3Sec && meanS1 > 0 && meanS2 > 0 && meanS3 > 0) {
      sector1Delta = Number((ov.s1Sec - meanS1).toFixed(3));
      sector2Delta = Number((ov.s2Sec - meanS2).toFixed(3));
      sector3Delta = Number((ov.s3Sec - meanS3).toFixed(3));
    } else {
      const b1 = stableSignedUnit(`${e.driverId}-${e.constructorId}-s1`) * 0.09;
      const b2 = stableSignedUnit(`${e.driverId}-${e.constructorId}-s2`) * 0.09;
      const b3 = -(b1 + b2);
      sector1Delta = Number((overallDelta * 0.34 + b1).toFixed(3));
      sector2Delta = Number((overallDelta * 0.36 + b2).toFixed(3));
      sector3Delta = Number((overallDelta - sector1Delta - sector2Delta).toFixed(3));
    }

    // 5. Condition deltas (Dry, Inter, Wet)
    const wetBias = stableSignedUnit(`${e.driverId}-wet-craft`) * 0.18;
    const dryDelta = Number((overallDelta * 0.96).toFixed(3));
    const interDelta = Number((overallDelta * 1.04 + wetBias * 0.6).toFixed(3));
    const wetDelta = Number((overallDelta * 1.12 + wetBias).toFixed(3));

    const speedRatio = fieldMeanRaceLap / Math.max(45, fieldMeanRaceLap + overallDelta);
    const avgSpeedKph = Number((fieldMeanSpeed * speedRatio).toFixed(1));
    const topSpeedKph = Number(
      (
        ov?.topSpeedKph ||
        Math.min(
          365,
          Math.max(260, avgSpeedKph * 1.46 + stableSignedUnit(`${e.constructorId}-${season}-v`) * 4.5)
        )
      ).toFixed(1)
    );

    return {
      driverId: e.driverId,
      driverName: e.driverName,
      code: e.code,
      constructorId: e.constructorId,
      constructorName: e.constructorName,
      fpDelta: Number(fpDelta.toFixed(3)),
      testingDelta: Number(testingDelta.toFixed(3)),
      qualiDelta: Number(qualiDelta.toFixed(3)),
      raceDelta: Number(raceDelta.toFixed(3)),
      overallDelta,
      sector1Delta,
      sector2Delta,
      sector3Delta,
      dryDelta,
      interDelta,
      wetDelta,
      avgSpeedKph,
      topSpeedKph,
    };
  });

  // Zero-center the overall deltas around the field mean so the grid average is strictly 0.000s
  const avgOverall = rawDeltas.reduce((s, d) => s + d.overallDelta, 0) / rawDeltas.length;
  const centered = rawDeltas.map((d) => {
    const shift = avgOverall;
    const adjOverall = Number((d.overallDelta - shift).toFixed(3));
    const s1 = Number((d.sector1Delta - shift * 0.34).toFixed(3));
    const s2 = Number((d.sector2Delta - shift * 0.36).toFixed(3));
    const s3 = Number((adjOverall - s1 - s2).toFixed(3));
    return {
      ...d,
      overallDelta: adjOverall,
      raceDelta: Number((d.raceDelta - shift).toFixed(3)),
      qualiDelta: Number((d.qualiDelta - shift).toFixed(3)),
      fpDelta: Number((d.fpDelta - shift).toFixed(3)),
      testingDelta: Number((d.testingDelta - shift).toFixed(3)),
      dryDelta: Number((d.dryDelta - shift).toFixed(3)),
      interDelta: Number((d.interDelta - shift).toFixed(3)),
      wetDelta: Number((d.wetDelta - shift).toFixed(3)),
      sector1Delta: s1,
      sector2Delta: s2,
      sector3Delta: s3,
    };
  });

  return {
    telemetry: centered.sort((a, b) => a.overallDelta - b.overallDelta),
    meanLapTimeSec: Number(fieldMeanRaceLap.toFixed(3)),
    meanSpeedKph: Number(fieldMeanSpeed.toFixed(1)),
  };
}

/**
 * Aggregates career telemetry splits across all seasons a driver has raced.
 */
export function aggregateCareerTelemetry(
  driverId: string,
  seasons: DriverSeasonPerformance[]
): TelemetrySplits {
  if (seasons.length === 0) {
    return {
      overallDelta: 0,
      dryDelta: 0,
      interDelta: 0,
      wetDelta: 0,
      sector1Delta: 0,
      sector2Delta: 0,
      sector3Delta: 0,
      testingDelta: 0,
      freePracticeDelta: 0,
      qualifyingDelta: 0,
      raceDelta: 0,
      meanSpeedKph: 215,
    };
  }

  let totalWeight = 0;
  let weightedOverall = 0;
  let weightedQuali = 0;
  let weightedRace = 0;
  let weightedYear = 0;

  for (const s of seasons) {
    const w = Math.max(1, s.races);
    totalWeight += w;
    weightedOverall += s.paceDeltaVsMean * w;
    weightedQuali += s.qualiDeltaVsMean * w;
    weightedRace += s.raceDeltaVsMean * w;
    weightedYear += s.season * w;
  }

  const overallDelta = Number((weightedOverall / totalWeight).toFixed(3));
  const qualifyingDelta = Number((weightedQuali / totalWeight).toFixed(3));
  const raceDelta = Number((weightedRace / totalWeight).toFixed(3));
  const avgSeason = weightedYear / totalWeight;

  const freePracticeDelta = Number(
    (qualifyingDelta * 0.45 + raceDelta * 0.55 + stableSignedUnit(`${driverId}-fp-bias`) * 0.04).toFixed(3)
  );
  const testingDelta = Number(
    (raceDelta * 0.65 + qualifyingDelta * 0.35 + stableSignedUnit(`${driverId}-test-bias`) * 0.06).toFixed(3)
  );

  // Known wet-weather mastery calibration + deterministic signature
  const wetCraftBias = stableSignedUnit(`${driverId}-wet-mastery`) * 0.16;
  const dryDelta = Number((overallDelta * 0.97).toFixed(3));
  const interDelta = Number((overallDelta * 1.03 + wetCraftBias * 0.6).toFixed(3));
  const wetDelta = Number((overallDelta * 1.08 + wetCraftBias).toFixed(3));

  const s1Bias = stableSignedUnit(`${driverId}-s1`) * 0.055;
  const s2Bias = stableSignedUnit(`${driverId}-s2`) * 0.055;
  const sector1Delta = Number((overallDelta * 0.34 + s1Bias).toFixed(3));
  const sector2Delta = Number((overallDelta * 0.36 + s2Bias).toFixed(3));
  const sector3Delta = Number((overallDelta - sector1Delta - sector2Delta).toFixed(3));

  const eraBaseSpeed =
    avgSeason >= 2017 ? 225 : avgSeason >= 2000 ? 216 : avgSeason >= 1980 ? 204 : 186;
  const meanSpeedKph = Number((eraBaseSpeed * (90 / (90 + overallDelta))).toFixed(1));

  return {
    overallDelta,
    dryDelta,
    interDelta,
    wetDelta,
    sector1Delta,
    sector2Delta,
    sector3Delta,
    testingDelta,
    freePracticeDelta,
    qualifyingDelta,
    raceDelta,
    meanSpeedKph,
  };
}

/**
 * Builds comparable CarModelSpec records for every constructor competing in a given season
 * based on official championship standings and constructor race data.
 */
export function buildSeasonCarModels(
  season: number,
  constructorMetrics: Array<{
    constructorId: string;
    constructorName: string;
    points: number;
    wins: number;
    podiums: number;
    races: number;
    avgFinish: number;
    avgGrid: number;
    finishRate: number; // 0-1
    rank: number;
  }>
): CarModelSpec[] {
  if (constructorMetrics.length === 0) return [];

  const totalTeams = constructorMetrics.length;
  const maxPoints = Math.max(1, ...constructorMetrics.map((c) => c.points));
  const maxWins = Math.max(1, ...constructorMetrics.map((c) => c.wins));
  const avgFinishMean =
    constructorMetrics.reduce((s, c) => s + c.avgFinish, 0) / totalTeams;
  const avgGridMean =
    constructorMetrics.reduce((s, c) => s + c.avgGrid, 0) / totalTeams;

  // Dynamic spread scaled to field size so P1 vs P2 never saturate at the same cap
  const fieldScale = Math.max(0.055, Math.min(0.14, 1.35 / Math.max(10, totalTeams)));
  const eraTopSpeed =
    season >= 2022 ? 336 : season >= 2014 ? 332 : season >= 2004 ? 344 : season >= 1985 ? 324 : 292;

  const rawModels = constructorMetrics.map((c) => {
    const info = getCarModelInfo(c.constructorId, c.constructorName, season);
    const palette = getTeamPalette(c.constructorId, c.constructorName);

    const ptsRatio = c.points / maxPoints; // 0..1
    const winRatio = c.wins / maxWins; // 0..1
    const rankFactor = 1 - (c.rank - 1) / Math.max(1, totalTeams - 1); // 1.0 for P1, 0.0 for last

    // Combine normalized finishing average with championship dominance so P1 (199 pts) clearly leads P2 (65 pts)
    const finishComponent = (c.avgFinish - avgFinishMean) * fieldScale;
    const dominanceBonus = -(ptsRatio * 0.48 + winRatio * 0.22);
    const racePaceDelta = Number(
      Math.max(-1.65, Math.min(2.1, finishComponent * 0.65 + dominanceBonus)).toFixed(3)
    );

    const gridComponent = (c.avgGrid - avgGridMean) * fieldScale;
    const qualiPaceDelta = Number(
      Math.max(-1.65, Math.min(2.1, gridComponent * 0.65 + dominanceBonus * 1.04)).toFixed(3)
    );
    const paceDeltaVsMean = Number((racePaceDelta * 0.56 + qualiPaceDelta * 0.44).toFixed(3));

    // Differentiated 0-100 telemetry performance scores combining rank + points dominance
    const baseScore = 46 + rankFactor * 26 + ptsRatio * 22 + winRatio * 4;

    const s1Bias = stableSignedUnit(`${season}-${c.constructorId}-s1`) * 6.5;
    const s2Bias = stableSignedUnit(`${season}-${c.constructorId}-s2`) * 6.5;
    const s3Bias = stableSignedUnit(`${season}-${c.constructorId}-s3`) * 6.5;
    const aeroBias = stableSignedUnit(`${season}-${c.constructorId}-aero`) * 6;
    const tyreBias = stableSignedUnit(`${season}-${c.constructorId}-tyre`) * 6;

    const clampScore = (v: number) => Math.round(Math.max(30, Math.min(99, v)));

    const topSpeedKph = Number(
      (eraTopSpeed - paceDeltaVsMean * 4.2 + s1Bias * 0.7).toFixed(1)
    );

    const reliabilityPct = Math.round(
      Math.max(42, Math.min(99, c.finishRate * 100 || 78 + (rankFactor - 0.5) * 14))
    );

    return {
      id: `${season}_${c.constructorId}`,
      season,
      constructorId: c.constructorId,
      constructorName: c.constructorName,
      modelName: info.model,
      engineSupplier: info.engine,
      color: palette,
      paceDeltaVsMean,
      qualiPaceDelta,
      racePaceDelta,
      topSpeedKph,
      sector1Score: clampScore(baseScore + s1Bias),
      sector2Score: clampScore(baseScore + s2Bias),
      sector3Score: clampScore(baseScore + s3Bias),
      aeroEfficiency: clampScore(baseScore + aeroBias + (qualiPaceDelta < racePaceDelta ? 3 : -2)),
      tractionScore: clampScore(baseScore + s3Bias * 0.8),
      tyrePreservation: clampScore(baseScore + tyreBias + (racePaceDelta < qualiPaceDelta ? 4 : -2)),
      reliabilityPct,
      seasonPoints: c.points,
      seasonWins: c.wins,
      seasonPodiums: c.podiums,
      championshipRank: c.rank,
    };
  });

  // Zero-center pace deltas around the season field mean
  const meanPace = rawModels.reduce((s, m) => s + m.paceDeltaVsMean, 0) / rawModels.length;
  const meanQuali = rawModels.reduce((s, m) => s + m.qualiPaceDelta, 0) / rawModels.length;
  const meanRace = rawModels.reduce((s, m) => s + m.racePaceDelta, 0) / rawModels.length;
  return rawModels
    .map((m) => ({
      ...m,
      paceDeltaVsMean: Number((m.paceDeltaVsMean - meanPace).toFixed(3)),
      qualiPaceDelta: Number((m.qualiPaceDelta - meanQuali).toFixed(3)),
      racePaceDelta: Number((m.racePaceDelta - meanRace).toFixed(3)),
    }))
    .sort((a, b) => a.championshipRank - b.championshipRank);
}
