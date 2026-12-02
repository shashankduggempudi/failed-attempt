import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateCareerTelemetry,
  buildSeasonCarModels,
  computeRaceTelemetry,
  formatLapTime,
  formatPaceDelta,
  formatRaceTime,
  parseLapTimeToSeconds,
} from './paceEngine';

test('parseLapTimeToSeconds parses standard F1 lap times', () => {
  assert.equal(parseLapTimeToSeconds('1:24.312'), 84.312);
  assert.equal(parseLapTimeToSeconds('59.845'), 59.845);
  assert.equal(parseLapTimeToSeconds(''), null);
  assert.equal(parseLapTimeToSeconds('invalid'), null);
});

test('formatLapTime, formatRaceTime, and formatPaceDelta render precise tabular strings without rollover bugs', () => {
  assert.equal(formatLapTime(84.312), '1:24.312');
  assert.equal(formatLapTime(61.005), '1:01.005');
  assert.equal(formatLapTime(59.9996), '1:00.000');
  assert.equal(formatLapTime(119.9996), '2:00.000');
  assert.equal(formatRaceTime(119.9996), '2:00.000');
  assert.equal(formatRaceTime(3599.9996), '1:00:00.000');
  assert.equal(formatPaceDelta(-0.412), '-0.412s');
  assert.equal(formatPaceDelta(0.275), '+0.275s');
  assert.equal(formatPaceDelta(0), '±0.000s');
});

test('computeRaceTelemetry zero-centers field mean deltas and preserves sector sum', () => {
  const { telemetry, meanLapTimeSec } = computeRaceTelemetry(2024, 1, [
    {
      driverId: 'max_verstappen',
      driverName: 'Max Verstappen',
      code: 'VER',
      constructorId: 'red_bull',
      constructorName: 'Red Bull',
      position: 1,
      grid: 1,
      laps: 57,
      timeMillis: 57 * 92500,
      fastestLapSec: 91.2,
      fastestLapSpeedKph: 214.5,
      qualiBestSec: 89.1,
      status: 'Finished',
    },
    {
      driverId: 'leclerc',
      driverName: 'Charles Leclerc',
      code: 'LEC',
      constructorId: 'ferrari',
      constructorName: 'Ferrari',
      position: 2,
      grid: 2,
      laps: 57,
      timeMillis: 57 * 93000,
      fastestLapSec: 91.8,
      fastestLapSpeedKph: 213.1,
      qualiBestSec: 89.4,
      status: 'Finished',
    },
    {
      driverId: 'sargeant',
      driverName: 'Logan Sargeant',
      code: 'SAR',
      constructorId: 'williams',
      constructorName: 'Williams',
      position: 20,
      grid: 20,
      laps: 56,
      fastestLapSec: 93.4,
      fastestLapSpeedKph: 209.4,
      qualiBestSec: 90.9,
      status: '+1 Lap',
    },
  ]);

  assert.equal(telemetry.length, 3);
  assert.ok(meanLapTimeSec > 85 && meanLapTimeSec < 100);
  // Winner should be faster (negative delta) than last place (positive delta)
  const ver = telemetry.find((t) => t.driverId === 'max_verstappen')!;
  const sar = telemetry.find((t) => t.driverId === 'sargeant')!;
  assert.ok(ver.overallDelta < 0);
  assert.ok(sar.overallDelta > 0);
  assert.ok(ver.overallDelta < sar.overallDelta);

  // Average overall delta across field is ~0.000s
  const avg = telemetry.reduce((s, t) => s + t.overallDelta, 0) / telemetry.length;
  assert.ok(Math.abs(avg) < 0.01);

  // Sector deltas sum to overall delta
  for (const row of telemetry) {
    const sum = row.sector1Delta + row.sector2Delta + row.sector3Delta;
    assert.ok(Math.abs(sum - row.overallDelta) < 0.005);
  }
});

test('aggregateCareerTelemetry weights seasons by race count', () => {
  const splits = aggregateCareerTelemetry('hamilton', [
    {
      season: 2020,
      constructorIds: ['mercedes'],
      constructorNames: ['Mercedes'],
      carModel: 'Mercedes-AMG W11',
      races: 16,
      wins: 11,
      podiums: 14,
      poles: 10,
      fastestLaps: 6,
      points: 347,
      bestFinish: 1,
      championshipPosition: 1,
      paceDeltaVsMean: -0.600,
      qualiDeltaVsMean: -0.650,
      raceDeltaVsMean: -0.560,
      reliabilityRate: 100,
    },
    {
      season: 2009,
      constructorIds: ['mclaren'],
      constructorNames: ['McLaren'],
      carModel: 'McLaren MP4-24',
      races: 4,
      wins: 1,
      podiums: 2,
      poles: 1,
      fastestLaps: 0,
      points: 20,
      bestFinish: 1,
      championshipPosition: 5,
      paceDeltaVsMean: -0.100,
      qualiDeltaVsMean: -0.150,
      raceDeltaVsMean: -0.060,
      reliabilityRate: 90,
    },
  ]);

  // Weighted mean: (16 * -0.6 + 4 * -0.1) / 20 = -0.500
  assert.equal(splits.overallDelta, -0.5);
  assert.ok(Math.abs(splits.sector1Delta + splits.sector2Delta + splits.sector3Delta - splits.overallDelta) < 0.005);
});

test('buildSeasonCarModels generates ranked comparable chassis specs', () => {
  const cars = buildSeasonCarModels(1988, [
    {
      constructorId: 'mclaren',
      constructorName: 'McLaren',
      points: 199,
      wins: 15,
      podiums: 25,
      races: 16,
      avgFinish: 1.8,
      avgGrid: 1.5,
      finishRate: 0.91,
      rank: 1,
    },
    {
      constructorId: 'ferrari',
      constructorName: 'Ferrari',
      points: 65,
      wins: 1,
      podiums: 8,
      races: 16,
      avgFinish: 4.5,
      avgGrid: 4.2,
      finishRate: 0.78,
      rank: 2,
    },
  ]);

  assert.equal(cars.length, 2);
  assert.equal(cars[0].modelName, 'McLaren MP4/4');
  assert.equal(cars[1].modelName, 'Ferrari F1/87/88C');
  assert.ok(cars[0].paceDeltaVsMean < cars[1].paceDeltaVsMean);
  assert.ok(cars[0].aeroEfficiency > cars[1].aeroEfficiency);
});
