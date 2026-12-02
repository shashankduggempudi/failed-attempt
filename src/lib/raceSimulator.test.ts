import test from 'node:test';
import assert from 'node:assert/strict';
import { computeProjectedFinalStandings, simulateRace } from './raceSimulator';
import { SIM_PRESETS } from '../data/presets';
import { getTeamPalette } from '../data/teamColors';
import type { ConstructorStanding, DriverStanding } from '../types/f1';

test('simulateRace handles full 24-car grid deterministically with identical seed', () => {
  const legends = SIM_PRESETS.find((p) => p.id === 'all_time_24')!;
  assert.equal(legends.entries.length, 24);

  const baseConfig = {
    mode: 'custom' as const,
    raceName: 'All-Time Legends GP',
    circuitId: 'spa',
    laps: 25,
    weather: 'dry' as const,
    trackTempC: 30,
    tyreDegMultiplier: 1.0,
    safetyCarProbMultiplier: 1.0,
    equalMachinery: false,
    gridOrderMode: 'qualifying' as const,
    seed: 2026042,
    entries: legends.entries,
  };

  const run1 = simulateRace(baseConfig);
  const run2 = simulateRace(baseConfig);

  assert.equal(run1.results.length, 24);
  assert.equal(run1.lapSnapshots.length, 25);
  assert.equal(run1.results[0].driverId, run2.results[0].driverId);
  assert.equal(run1.results[0].totalTimeSec, run2.results[0].totalTimeSec);
  assert.equal(run1.results[0].gapText, 'Winner');
  assert.equal(run1.results[0].points, 25);
  assert.ok(run1.results[0].winProbabilityPct > 0);
  assert.ok(run1.results[0].podiumProbabilityPct > 0);
  assert.ok(run1.fastestLap.timeSec > 70 && run1.fastestLap.timeSec < 160);
});

test('simulateRace dynamic weather triggers wet tyre transitions and weather events', () => {
  const turbo = SIM_PRESETS.find((p) => p.id === 'turbo_1988')!;
  const res = simulateRace({
    mode: 'custom',
    raceName: 'Suzuka Dynamic Test',
    circuitId: 'suzuka',
    laps: 30,
    weather: 'dynamic',
    rainChangeLap: 10,
    trackTempC: 24,
    tyreDegMultiplier: 1.0,
    safetyCarProbMultiplier: 0.5,
    equalMachinery: false,
    gridOrderMode: 'custom',
    seed: 99123,
    entries: turbo.entries,
  });

  const weatherEvents = res.events.filter((e) => e.type === 'WEATHER');
  assert.ok(weatherEvents.length >= 2, 'Dynamic weather should produce rain onset and drying transitions');

  // At least one finisher should have run INTER or WET tyres
  const usedWetTyres = res.results.some((r) => r.stints.includes('INTER') || r.stints.includes('WET'));
  assert.ok(usedWetTyres, 'Cars should switch to wet-weather tyres during dynamic rain');
});

test('simulateRace equalMachinery neutralizes car pace gap', () => {
  const fastDriverSlowCar = {
    slotId: 'd1',
    driverId: 'senna',
    driverName: 'Ayrton Senna',
    code: 'SEN',
    driverSeason: 1988,
    driverPaceDelta: -0.60,
    wetSkillDelta: -0.5,
    consistency: 98,
    constructorId: 'minardi',
    constructorName: 'Minardi',
    carSeason: 1988,
    carModel: 'Minardi M188',
    carPaceDelta: 1.80,
    carReliability: 99,
    carTyrePreservation: 90,
    carColor: '#94A3B8',
    gridPosition: 1,
  };
  const slowDriverFastCar = {
    slotId: 'd2',
    driverId: 'test_driver',
    driverName: 'Average Driver',
    code: 'AVG',
    driverSeason: 2023,
    driverPaceDelta: 0.25,
    wetSkillDelta: 0.1,
    consistency: 92,
    constructorId: 'red_bull',
    constructorName: 'Red Bull',
    carSeason: 2023,
    carModel: 'Red Bull RB19',
    carPaceDelta: -0.90,
    carReliability: 99,
    carTyrePreservation: 90,
    carColor: '#3671C6',
    gridPosition: 2,
  };

  const unequal = simulateRace({
    mode: 'custom',
    raceName: 'Unequal Machinery',
    circuitId: 'monza',
    laps: 20,
    weather: 'dry',
    trackTempC: 28,
    tyreDegMultiplier: 0.8,
    safetyCarProbMultiplier: 0,
    equalMachinery: false,
    gridOrderMode: 'custom',
    seed: 12345,
    entries: [fastDriverSlowCar, slowDriverFastCar],
  });

  const equal = simulateRace({
    mode: 'custom',
    raceName: 'Equal Machinery',
    circuitId: 'monza',
    laps: 20,
    weather: 'dry',
    trackTempC: 28,
    tyreDegMultiplier: 0.8,
    safetyCarProbMultiplier: 0,
    equalMachinery: true,
    gridOrderMode: 'custom',
    seed: 12345,
    entries: [fastDriverSlowCar, slowDriverFastCar],
  });

  // With unequal machinery, the dominant car wins; with equal machinery, the faster driver wins
  assert.equal(unequal.results[0].driverId, 'test_driver');
  assert.equal(equal.results[0].driverId, 'senna');
});

test('computeProjectedFinalStandings projects season championship changes accurately', () => {
  const preset = SIM_PRESETS.find((p) => p.id === '2026_grid')!;
  const sim = simulateRace({
    mode: 'upcoming',
    raceName: '2026 Abu Dhabi Grand Prix',
    circuitId: 'yas_marina',
    laps: 25,
    weather: 'dry',
    trackTempC: 30,
    tyreDegMultiplier: 1.0,
    safetyCarProbMultiplier: 0,
    equalMachinery: false,
    gridOrderMode: 'custom',
    seed: 20261206,
    entries: preset.entries,
  });

  const winner = sim.results[0];
  const runnerUp = sim.results[1];

  // Put the race winner 5 points behind runnerUp pre-race so the 7-point swing (25 vs 18) flips P1!
  const preDrivers: DriverStanding[] = [
    {
      position: 1,
      positionText: '1',
      points: 300,
      wins: 6,
      driver: {
        driverId: runnerUp.driverId,
        code: runnerUp.code,
        givenName: runnerUp.driverName.split(' ')[0],
        familyName: runnerUp.driverName.split(' ').slice(1).join(' '),
        fullName: runnerUp.driverName,
      },
      constructors: [
        {
          constructorId: runnerUp.constructorId,
          name: runnerUp.constructorName,
          color: getTeamPalette(runnerUp.constructorId, runnerUp.constructorName),
        },
      ],
    },
    {
      position: 2,
      positionText: '2',
      points: 295,
      wins: 5,
      driver: {
        driverId: winner.driverId,
        code: winner.code,
        givenName: winner.driverName.split(' ')[0],
        familyName: winner.driverName.split(' ').slice(1).join(' '),
        fullName: winner.driverName,
      },
      constructors: [
        {
          constructorId: winner.constructorId,
          name: winner.constructorName,
          color: getTeamPalette(winner.constructorId, winner.constructorName),
        },
      ],
    },
  ];

  const preConstructors: ConstructorStanding[] = [
    {
      position: 1,
      positionText: '1',
      points: 500,
      wins: 10,
      constructor: {
        constructorId: runnerUp.constructorId,
        name: runnerUp.constructorName,
        color: getTeamPalette(runnerUp.constructorId, runnerUp.constructorName),
      },
    },
    ...(winner.constructorId !== runnerUp.constructorId
      ? [
          {
            position: 2,
            positionText: '2',
            points: 498,
            wins: 9,
            constructor: {
              constructorId: winner.constructorId,
              name: winner.constructorName,
              color: getTeamPalette(winner.constructorId, winner.constructorName),
            },
          },
        ]
      : []),
  ];

  const projected = computeProjectedFinalStandings(sim, preDrivers, preConstructors);
  assert.equal(projected.mode, 'season');
  assert.equal(projected.drivers[0].driverId, winner.driverId);
  assert.equal(projected.drivers[0].finalPoints, 320);
  assert.equal(projected.drivers[0].finalWins, 6);
  assert.equal(projected.drivers[0].positionChange, 1);
  assert.equal(projected.drivers[1].driverId, runnerUp.driverId);
  assert.equal(projected.drivers[1].finalPoints, 318);
  assert.equal(projected.drivers[1].positionChange, -1);
  assert.equal(projected.drivers[1].gapToLeader, 2);
});

test('computeProjectedFinalStandings aggregates constructor points in custom race mode', () => {
  const legends = SIM_PRESETS.find((p) => p.id === 'all_time_24')!;
  const sim = simulateRace({
    mode: 'custom',
    raceName: 'Legends GP',
    circuitId: 'spa',
    laps: 20,
    weather: 'dry',
    trackTempC: 28,
    tyreDegMultiplier: 1.0,
    safetyCarProbMultiplier: 0.5,
    equalMachinery: false,
    gridOrderMode: 'qualifying',
    seed: 2026042,
    entries: legends.entries,
  });

  const standings = computeProjectedFinalStandings(sim);
  assert.equal(standings.mode, 'race');
  assert.equal(standings.drivers.length, 24);
  assert.equal(standings.drivers[0].finalPoints, 25);
  assert.equal(standings.drivers[0].finalWins, 1);

  const totalDriverPts = standings.drivers.reduce((s, d) => s + d.finalPoints, 0);
  const totalConstructorPts = standings.constructors.reduce((s, c) => s + c.finalPoints, 0);
  assert.equal(totalConstructorPts, totalDriverPts);
  assert.ok(standings.constructors[0].finalPoints >= standings.constructors[1].finalPoints);
});

test('simulateRace does not apply phantom dirty-air drag when cars are separated by multiple seconds', () => {
  // Two identical-pace cars separated by a slower P1 car shouldn't suffer phantom traffic drag
  // once separated by >2s; compare a clean 1-car run vs a 2-car run where P1 is 1.5s/lap faster
  // so P2 is always >1.5s behind and should experience virtually no dirty-air penalty after lap 2.
  const fastLeader = {
    slotId: 'p1',
    driverId: 'leader',
    driverName: 'Fast Leader',
    code: 'LDR',
    driverSeason: 2024,
    driverPaceDelta: -1.5,
    wetSkillDelta: 0,
    consistency: 100,
    constructorId: 'red_bull',
    constructorName: 'Red Bull',
    carSeason: 2024,
    carModel: 'Red Bull RB20',
    carPaceDelta: -1.0,
    carReliability: 100,
    carTyrePreservation: 95,
    carColor: '#3671C6',
    gridPosition: 1,
  };
  const trailingCar = {
    slotId: 'p2',
    driverId: 'trailer',
    driverName: 'Clean Air Chaser',
    code: 'CHS',
    driverSeason: 2024,
    driverPaceDelta: 0.4,
    wetSkillDelta: 0,
    consistency: 100,
    constructorId: 'haas',
    constructorName: 'Haas',
    carSeason: 2024,
    carModel: 'Haas VF-24',
    carPaceDelta: 0.6,
    carReliability: 100,
    carTyrePreservation: 95,
    carColor: '#B6BABD',
    gridPosition: 2,
  };

  const soloRun = simulateRace({
    mode: 'custom',
    raceName: 'Solo Benchmark',
    circuitId: 'monaco', // high overtakingDifficulty (0.94) would amplify any phantom dirty-air bug
    laps: 15,
    weather: 'dry',
    trackTempC: 26,
    tyreDegMultiplier: 0.5,
    safetyCarProbMultiplier: 0,
    equalMachinery: false,
    gridOrderMode: 'custom',
    seed: 7777,
    entries: [{ ...trailingCar, gridPosition: 1 }],
  });

  const twoCarRun = simulateRace({
    mode: 'custom',
    raceName: 'Two-Car Separation Test',
    circuitId: 'monaco',
    laps: 15,
    weather: 'dry',
    trackTempC: 26,
    tyreDegMultiplier: 0.5,
    safetyCarProbMultiplier: 0,
    equalMachinery: false,
    gridOrderMode: 'custom',
    seed: 7777,
    entries: [fastLeader, trailingCar],
  });

  const soloTime = soloRun.results[0].totalTimeSec;
  const trailerResult = twoCarRun.results.find((r) => r.driverId === 'trailer')!;
  // Grid offset is ~0.22s + minor RNG variance; with the old bug, phantom dirty air on Monaco
  // added +0.6s/lap (~8-9s over 15 laps). Without phantom dirty air, difference stays small (<3s).
  assert.ok(
    Math.abs(trailerResult.totalTimeSec - soloTime) < 3.0,
    `Expected trailing car in clean air to stay within 3s of solo time, got diff ${(trailerResult.totalTimeSec - soloTime).toFixed(2)}s`,
  );
});

test('simulateRace dry pit strategies use distinct planned compounds', () => {
  const preset = SIM_PRESETS.find((p) => p.id === '2026_grid')!;
  const res = simulateRace({
    mode: 'upcoming',
    raceName: 'Dry Strategy Compound Check',
    circuitId: 'bahrain',
    laps: 50,
    weather: 'dry',
    trackTempC: 32,
    tyreDegMultiplier: 1.0,
    safetyCarProbMultiplier: 0,
    equalMachinery: false,
    gridOrderMode: 'custom',
    seed: 20260501,
    entries: preset.entries.slice(0, 6),
  });

  const finishersWithStops = res.results.filter((r) => r.status === 'Finished' && r.pitStops >= 1);
  assert.ok(finishersWithStops.length > 0, '50-lap dry race should trigger pit stops');
  for (const r of finishersWithStops) {
    const distinct = new Set(r.stints);
    assert.ok(
      distinct.size >= 2,
      `Expected ${r.driverName} to use at least 2 distinct dry compounds, got ${r.stints.join(' -> ')}`,
    );
  }
});
