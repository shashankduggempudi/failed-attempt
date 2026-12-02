export interface TeamPalette {
  id: string;
  name: string;
  accent: string; // Primary hex color (works on dark)
  accentLight: string; // Slightly deepened hex for WCAG contrast on light backgrounds
  accentFg: string; // Text color on top of accent background
  secondary: string;
}

export interface DriverSummary {
  driverId: string;
  permanentNumber?: string;
  code?: string;
  givenName: string;
  familyName: string;
  fullName: string;
  dateOfBirth?: string;
  nationality?: string;
  url?: string;
}

export interface ConstructorSummary {
  constructorId: string;
  name: string;
  nationality?: string;
  url?: string;
  color: TeamPalette;
}

export interface DriverStanding {
  position: number;
  positionText: string;
  points: number;
  wins: number;
  driver: DriverSummary;
  constructors: ConstructorSummary[];
}

export interface ConstructorStanding {
  position: number;
  positionText: string;
  points: number;
  wins: number;
  constructor: ConstructorSummary;
}

export interface RaceScheduleItem {
  season: number;
  round: number;
  raceName: string;
  circuitId: string;
  circuitName: string;
  locality: string;
  country: string;
  date: string;
  time?: string;
  winner?: string;
  winnerConstructorId?: string;
  winnerConstructorName?: string;
  completed: boolean;
}

export interface SeasonOverview {
  season: number;
  driverStandings: DriverStanding[];
  constructorStandings: ConstructorStanding[];
  races: RaceScheduleItem[];
  source: 'live' | 'cache' | 'fallback';
}

export interface RaceResultRow {
  position: number;
  positionText: string;
  points: number;
  driver: DriverSummary;
  constructor: ConstructorSummary;
  grid: number;
  laps: number;
  status: string;
  timeText?: string;
  timeMillis?: number;
  fastestLapRank?: number;
  fastestLapTime?: string;
  fastestLapSpeedKph?: number;
  paceDeltaVsMean: number; // +/- seconds relative to field mean
}

export interface QualifyingResultRow {
  position: number;
  driver: DriverSummary;
  constructor: ConstructorSummary;
  q1?: string;
  q2?: string;
  q3?: string;
  bestTimeSec?: number;
  deltaToMean?: number;
}

export interface DriverRaceTelemetry {
  driverId: string;
  driverName: string;
  code: string;
  constructorId: string;
  constructorName: string;
  fpDelta: number;
  testingDelta: number;
  qualiDelta: number;
  raceDelta: number;
  overallDelta: number;
  sector1Delta: number;
  sector2Delta: number;
  sector3Delta: number;
  dryDelta: number;
  interDelta: number;
  wetDelta: number;
  avgSpeedKph: number;
  topSpeedKph: number;
}

export interface RaceDetail {
  season: number;
  round: number;
  raceName: string;
  circuitId: string;
  circuitName: string;
  locality: string;
  country: string;
  date: string;
  results: RaceResultRow[];
  qualifying: QualifyingResultRow[];
  telemetry: DriverRaceTelemetry[];
  telemetrySource: 'openf1' | 'ergast-derived';
  meanLapTimeSec: number;
  meanSpeedKph: number;
  weatherSummary: {
    condition: 'Dry' | 'Damp' | 'Wet' | 'Mixed';
    airTempC: number;
    trackTempC: number;
  };
}

export interface TelemetrySplits {
  overallDelta: number; // +/- seconds per lap relative to field mean (negative = faster)
  dryDelta: number;
  interDelta: number;
  wetDelta: number;
  sector1Delta: number; // High-speed / power
  sector2Delta: number; // Technical / aero
  sector3Delta: number; // Braking / traction
  testingDelta: number;
  freePracticeDelta: number;
  qualifyingDelta: number;
  raceDelta: number;
  meanSpeedKph: number;
}

export interface DriverSeasonPerformance {
  season: number;
  constructorIds: string[];
  constructorNames: string[];
  carModel: string;
  races: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  points: number;
  bestFinish: number | null;
  championshipPosition: number | null;
  paceDeltaVsMean: number;
  qualiDeltaVsMean: number;
  raceDeltaVsMean: number;
  reliabilityRate: number;
}

export interface DriverTeamStint {
  constructorId: string;
  constructorName: string;
  fromSeason: number;
  toSeason: number;
  races: number;
  wins: number;
  podiums: number;
  points: number;
  color: TeamPalette;
}

export interface DriverProfile {
  driver: DriverSummary;
  primaryTeam: TeamPalette;
  careerStats: {
    seasonsCount: number;
    firstSeason: number;
    lastSeason: number;
    races: number;
    wins: number;
    podiums: number;
    poles: number;
    fastestLaps: number;
    points: number;
    championships: number;
    bestFinish: number | null;
    dnfCount: number;
  };
  telemetry: TelemetrySplits;
  seasons: DriverSeasonPerformance[];
  teamHistory: DriverTeamStint[];
  recentResults: Array<{
    season: number;
    round: number;
    raceName: string;
    constructorName: string;
    grid: number;
    positionText: string;
    points: number;
    status: string;
    paceDelta: number;
  }>;
}

export interface CarModelSpec {
  id: string;
  season: number;
  constructorId: string;
  constructorName: string;
  modelName: string;
  engineSupplier: string;
  color: TeamPalette;
  paceDeltaVsMean: number; // +/- seconds relative to season field mean
  qualiPaceDelta: number;
  racePaceDelta: number;
  topSpeedKph: number;
  sector1Score: number; // 0-100
  sector2Score: number; // 0-100
  sector3Score: number; // 0-100
  aeroEfficiency: number; // 0-100
  tractionScore: number; // 0-100
  tyrePreservation: number; // 0-100
  reliabilityPct: number; // 0-100
  seasonPoints: number;
  seasonWins: number;
  seasonPodiums: number;
  championshipRank: number;
}

export interface ConstructorDriverEntry {
  driverId: string;
  fullName: string;
  nationality?: string;
  firstSeason: number;
  lastSeason: number;
  races: number;
  wins: number;
  podiums: number;
  points: number;
  avgPaceDelta: number;
}

export interface ConstructorSeasonSummary {
  season: number;
  carModel: string;
  championshipPos: number | null;
  points: number;
  wins: number;
  podiums: number;
  races: number;
  paceDeltaVsMean: number;
}

export interface ConstructorProfile {
  constructor: ConstructorSummary;
  careerStats: {
    firstSeason: number;
    lastSeason: number;
    seasonsActive: number;
    championships: number;
    races: number;
    wins: number;
    podiums: number;
    poles: number;
    points: number;
    meanPaceDelta: number;
  };
  drivers: ConstructorDriverEntry[];
  seasons: ConstructorSeasonSummary[];
  latestCar: CarModelSpec | null;
}

export interface CircuitProfile {
  circuitId: string;
  name: string;
  locality: string;
  country: string;
  laps: number;
  lengthKm: number;
  baseLapSec: number;
  s1Weight: number; // High-speed / power emphasis
  s2Weight: number; // Aero / medium-high corners emphasis
  s3Weight: number; // Slow corners / traction / braking emphasis
  overtakingDifficulty: number; // 0-1 (1 = Monaco, 0.25 = Monza/Bahrain)
  tyreDegradation: number; // 0-1 (1 = high deg)
  safetyCarBaseProb: number; // 0-1
  pitLossSec: number;
  svgPath: string; // Clean normalized 200x120 circuit outline path
}

export type WeatherMode = 'dry' | 'light_rain' | 'heavy_rain' | 'dynamic';
export type TyreCompound = 'SOFT' | 'MEDIUM' | 'HARD' | 'INTER' | 'WET';

export interface SimDriverEntry {
  slotId: string;
  driverId: string;
  driverName: string;
  code: string;
  driverSeason: number;
  driverPaceDelta: number; // +/- seconds relative to mean (negative = faster)
  wetSkillDelta: number; // +/- seconds extra advantage in rain
  consistency: number; // 0-100
  constructorId: string;
  constructorName: string;
  carSeason: number;
  carModel: string;
  carPaceDelta: number; // +/- seconds relative to mean
  carReliability: number; // 0-100
  carTyrePreservation: number; // 0-100
  carColor: string;
  gridPosition?: number;
}

export interface SimConfig {
  mode: 'upcoming' | 'custom';
  raceName: string;
  circuitId: string;
  laps: number;
  weather: WeatherMode;
  rainChangeLap?: number; // For dynamic weather
  trackTempC: number;
  tyreDegMultiplier: number; // 0.6 to 1.6
  safetyCarProbMultiplier: number; // 0 to 2
  equalMachinery: boolean;
  gridOrderMode: 'qualifying' | 'custom';
  seed: number;
  entries: SimDriverEntry[];
}

export interface SimEvent {
  lap: number;
  type: 'START' | 'PIT' | 'WEATHER' | 'SAFETY_CAR' | 'OVERTAKE' | 'DNF' | 'FASTEST_LAP' | 'FINISH';
  message: string;
  driverCode?: string;
}

export interface SimLapDriverState {
  slotId: string;
  code: string;
  position: number;
  gapToLeaderSec: number;
  lastLapSec: number;
  compound: TyreCompound;
  tyreAge: number;
  pits: number;
  retired: boolean;
}

export interface SimLapSnapshot {
  lap: number;
  weather: 'Dry' | 'Light Rain' | 'Heavy Rain';
  safetyCar: boolean;
  standings: SimLapDriverState[];
}

export interface SimDriverResult {
  slotId: string;
  position: number;
  gridPosition: number;
  positionChange: number;
  driverId: string;
  driverName: string;
  code: string;
  driverSeason: number;
  constructorId: string;
  constructorName: string;
  carModel: string;
  carSeason: number;
  carColor: string;
  lapsCompleted: number;
  totalTimeSec: number;
  gapText: string;
  bestLapSec: number;
  avgLapSec: number;
  pitStops: number;
  stints: TyreCompound[];
  status: string;
  points: number;
  winProbabilityPct: number;
  podiumProbabilityPct: number;
}

export interface SimResult {
  config: SimConfig;
  circuit: CircuitProfile;
  results: SimDriverResult[];
  fastestLap: {
    driverName: string;
    code: string;
    lap: number;
    timeSec: number;
  };
  lapSnapshots: SimLapSnapshot[];
  events: SimEvent[];
}

export interface ProjectedDriverStanding {
  finalPosition: number;
  prePosition: number;
  positionChange: number;
  driverId: string;
  driverName: string;
  code: string;
  constructorId: string;
  constructorName: string;
  carModel?: string;
  carColor: string;
  prePoints: number;
  racePoints: number;
  finalPoints: number;
  preWins: number;
  finalWins: number;
  racePosition?: number;
  raceStatus?: string;
  gapToLeader: number;
}

export interface ProjectedConstructorStanding {
  finalPosition: number;
  prePosition: number;
  positionChange: number;
  constructorId: string;
  constructorName: string;
  carColor: string;
  prePoints: number;
  racePoints: number;
  finalPoints: number;
  preWins: number;
  finalWins: number;
  gapToLeader: number;
}

export interface ProjectedFinalStandings {
  mode: 'season' | 'race';
  drivers: ProjectedDriverStanding[];
  constructors: ProjectedConstructorStanding[];
}

export interface UpcomingRaceBundle {
  season: number;
  race: RaceScheduleItem;
  circuit: CircuitProfile;
  gridEntries: SimDriverEntry[];
  forecast: {
    weather: WeatherMode;
    trackTempC: number;
    summary: string;
  };
  standingsTop5: DriverStanding[];
  driverStandings: DriverStanding[];
  constructorStandings: ConstructorStanding[];
}
