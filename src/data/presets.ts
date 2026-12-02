import type { SimDriverEntry } from '../types/f1';
import { getTeamPalette } from './teamColors';

export interface GridPreset {
  id: string;
  label: string;
  description: string;
  defaultCircuitId: string;
  entries: SimDriverEntry[];
}

function makeEntry(
  slotIdx: number,
  driverId: string,
  driverName: string,
  code: string,
  driverSeason: number,
  driverPaceDelta: number,
  wetSkillDelta: number,
  consistency: number,
  constructorId: string,
  constructorName: string,
  carSeason: number,
  carModel: string,
  carPaceDelta: number,
  carReliability: number,
  carTyrePreservation: number
): SimDriverEntry {
  return {
    slotId: `slot_${slotIdx}_${driverId}_${carSeason}`,
    driverId,
    driverName,
    code,
    driverSeason,
    driverPaceDelta,
    wetSkillDelta,
    consistency,
    constructorId,
    constructorName,
    carSeason,
    carModel,
    carPaceDelta,
    carReliability,
    carTyrePreservation,
    carColor: getTeamPalette(constructorId, constructorName).accent,
    gridPosition: slotIdx,
  };
}

export const SIM_PRESETS: GridPreset[] = [
  {
    id: 'all_time_24',
    label: 'All-Time Legends (24 Cars)',
    description: '24 iconic world champions and race winners from 1950 to 2026 in their signature championship machinery.',
    defaultCircuitId: 'spa',
    entries: [
      makeEntry(1, 'senna', 'Ayrton Senna', 'SEN', 1988, -0.49, -0.58, 93, 'mclaren', 'McLaren', 1988, 'McLaren MP4/4', -0.46, 86, 86),
      makeEntry(2, 'michael_schumacher', 'Michael Schumacher', 'MSC', 2004, -0.48, -0.52, 97, 'ferrari', 'Ferrari', 2004, 'Ferrari F2004', -0.48, 96, 94),
      makeEntry(3, 'max_verstappen', 'Max Verstappen', 'VER', 2023, -0.47, -0.49, 98, 'red_bull', 'Red Bull', 2023, 'Red Bull RB19', -0.45, 97, 96),
      makeEntry(4, 'hamilton', 'Lewis Hamilton', 'HAM', 2020, -0.46, -0.46, 97, 'mercedes', 'Mercedes', 2020, 'Mercedes-AMG W11', -0.49, 96, 95),
      makeEntry(5, 'fangio', 'Juan Manuel Fangio', 'FAN', 1955, -0.45, -0.35, 95, 'mercedes', 'Mercedes', 1955, 'Mercedes-Benz W196', -0.38, 84, 88),
      makeEntry(6, 'clark', 'Jim Clark', 'CLA', 1965, -0.46, -0.44, 94, 'team_lotus', 'Team Lotus', 1965, 'Lotus 33', -0.36, 78, 90),
      makeEntry(7, 'prost', 'Alain Prost', 'PRO', 1989, -0.42, -0.22, 98, 'mclaren', 'McLaren', 1989, 'McLaren MP4/5', -0.40, 88, 96),
      makeEntry(8, 'alonso', 'Fernando Alonso', 'ALO', 2006, -0.41, -0.38, 96, 'renault', 'Renault', 2006, 'Renault R26', -0.32, 92, 91),
      makeEntry(9, 'vettel', 'Sebastian Vettel', 'VET', 2013, -0.40, -0.34, 94, 'red_bull', 'Red Bull', 2013, 'Red Bull RB9', -0.42, 94, 91),
      makeEntry(10, 'lauda', 'Niki Lauda', 'LAU', 1975, -0.38, -0.26, 96, 'ferrari', 'Ferrari', 1975, 'Ferrari 312T', -0.35, 86, 92),
      makeEntry(11, 'stewart', 'Jackie Stewart', 'STE', 1971, -0.39, -0.42, 95, 'tyrrell', 'Tyrrell', 1971, 'Tyrrell 003', -0.31, 84, 90),
      makeEntry(12, 'leclerc', 'Charles Leclerc', 'LEC', 2024, -0.36, -0.24, 92, 'ferrari', 'Ferrari', 2024, 'Ferrari SF-24', -0.29, 95, 89),
      makeEntry(13, 'norris', 'Lando Norris', 'NOR', 2025, -0.35, -0.28, 93, 'mclaren', 'McLaren', 2025, 'McLaren MCL39', -0.38, 96, 93),
      makeEntry(14, 'mansell', 'Nigel Mansell', 'MAN', 1992, -0.36, -0.28, 89, 'williams', 'Williams', 1992, 'Williams FW14B', -0.47, 86, 87),
      makeEntry(15, 'hakkinen', 'Mika Häkkinen', 'HAK', 1998, -0.37, -0.25, 92, 'mclaren', 'McLaren', 1998, 'McLaren MP4/13', -0.37, 88, 88),
      makeEntry(16, 'raikkonen', 'Kimi Räikkönen', 'RAI', 2005, -0.36, -0.22, 91, 'mclaren', 'McLaren', 2005, 'McLaren MP4-20', -0.35, 82, 89),
      makeEntry(17, 'piastri', 'Oscar Piastri', 'PIA', 2025, -0.33, -0.24, 93, 'mclaren', 'McLaren', 2025, 'McLaren MCL39', -0.38, 96, 92),
      makeEntry(18, 'russell', 'George Russell', 'RUS', 2025, -0.32, -0.26, 93, 'mercedes', 'Mercedes', 2025, 'Mercedes-AMG W16', -0.26, 95, 90),
      makeEntry(19, 'piquet', 'Nelson Piquet', 'PIQ', 1987, -0.31, -0.18, 92, 'williams', 'Williams', 1987, 'Williams FW11B', -0.36, 85, 89),
      makeEntry(20, 'ascari', 'Alberto Ascari', 'ASC', 1952, -0.38, -0.24, 94, 'ferrari', 'Ferrari', 1952, 'Ferrari 500', -0.34, 83, 88),
      makeEntry(21, 'moss', 'Stirling Moss', 'MOS', 1958, -0.37, -0.34, 92, 'vanwall', 'Vanwall', 1958, 'Vanwall VW5', -0.24, 79, 86),
      makeEntry(22, 'button', 'Jenson Button', 'BUT', 2009, -0.27, -0.45, 95, 'brawn', 'Brawn GP', 2009, 'Brawn BGP 001', -0.34, 95, 95),
      makeEntry(23, 'rosberg', 'Nico Rosberg', 'ROS', 2016, -0.34, -0.20, 95, 'mercedes', 'Mercedes', 2016, 'Mercedes F1 W07 Hybrid', -0.44, 94, 91),
      makeEntry(24, 'gilles_villeneuve', 'Gilles Villeneuve', 'VIL', 1979, -0.35, -0.44, 86, 'ferrari', 'Ferrari', 1979, 'Ferrari 312T4', -0.28, 82, 82),
    ],
  },
  {
    id: '2026_grid',
    label: '2026 Championship Grid (22 Cars)',
    description: 'The 2026 regulation era grid featuring Audi, Cadillac, Mercedes, Ferrari, McLaren, and Red Bull.',
    defaultCircuitId: 'yas_marina',
    entries: [
      makeEntry(1, 'russell', 'George Russell', 'RUS', 2026, -0.36, -0.28, 94, 'mercedes', 'Mercedes', 2026, 'Mercedes-AMG W17', -0.36, 95, 92),
      makeEntry(2, 'antonelli', 'Kimi Antonelli', 'ANT', 2026, -0.26, -0.24, 89, 'mercedes', 'Mercedes', 2026, 'Mercedes-AMG W17', -0.36, 95, 90),
      makeEntry(3, 'leclerc', 'Charles Leclerc', 'LEC', 2026, -0.38, -0.26, 93, 'ferrari', 'Ferrari', 2026, 'Ferrari SF-26', -0.33, 94, 91),
      makeEntry(4, 'hamilton', 'Lewis Hamilton', 'HAM', 2026, -0.37, -0.42, 95, 'ferrari', 'Ferrari', 2026, 'Ferrari SF-26', -0.33, 94, 93),
      makeEntry(5, 'norris', 'Lando Norris', 'NOR', 2026, -0.36, -0.29, 93, 'mclaren', 'McLaren', 2026, 'McLaren MCL40', -0.34, 95, 93),
      makeEntry(6, 'piastri', 'Oscar Piastri', 'PIA', 2026, -0.34, -0.25, 94, 'mclaren', 'McLaren', 2026, 'McLaren MCL40', -0.34, 95, 92),
      makeEntry(7, 'max_verstappen', 'Max Verstappen', 'VER', 2026, -0.45, -0.48, 97, 'red_bull', 'Red Bull', 2026, 'Red Bull RB22', -0.25, 93, 92),
      makeEntry(8, 'hadjar', 'Isack Hadjar', 'HAD', 2026, -0.14, -0.14, 87, 'red_bull', 'Red Bull', 2026, 'Red Bull RB22', -0.25, 93, 88),
      makeEntry(9, 'alonso', 'Fernando Alonso', 'ALO', 2026, -0.31, -0.35, 95, 'aston_martin', 'Aston Martin', 2026, 'Aston Martin AMR26', -0.14, 92, 90),
      makeEntry(10, 'stroll', 'Lance Stroll', 'STR', 2026, 0.08, -0.15, 86, 'aston_martin', 'Aston Martin', 2026, 'Aston Martin AMR26', -0.14, 92, 87),
      makeEntry(11, 'sainz', 'Carlos Sainz', 'SAI', 2026, -0.25, -0.20, 94, 'williams', 'Williams', 2026, 'Williams FW48', -0.06, 93, 90),
      makeEntry(12, 'albon', 'Alexander Albon', 'ALB', 2026, -0.18, -0.18, 91, 'williams', 'Williams', 2026, 'Williams FW48', -0.06, 93, 89),
      makeEntry(13, 'gasly', 'Pierre Gasly', 'GAS', 2026, -0.15, -0.20, 91, 'alpine', 'Alpine', 2026, 'Alpine A526', 0.04, 91, 88),
      makeEntry(14, 'colapinto', 'Franco Colapinto', 'COL', 2026, -0.04, -0.10, 86, 'alpine', 'Alpine', 2026, 'Alpine A526', 0.04, 91, 87),
      makeEntry(15, 'ocon', 'Esteban Ocon', 'OCO', 2026, -0.12, -0.24, 92, 'haas', 'Haas F1 Team', 2026, 'Haas VF-26', 0.12, 92, 89),
      makeEntry(16, 'bearman', 'Oliver Bearman', 'BEA', 2026, -0.08, -0.12, 88, 'haas', 'Haas F1 Team', 2026, 'Haas VF-26', 0.12, 92, 88),
      makeEntry(17, 'lawson', 'Liam Lawson', 'LAW', 2026, -0.10, -0.14, 89, 'rb', 'RB F1 Team', 2026, 'VCARB 03', 0.14, 92, 88),
      makeEntry(18, 'lindblad', 'Arvid Lindblad', 'LIN', 2026, 0.04, -0.06, 85, 'rb', 'RB F1 Team', 2026, 'VCARB 03', 0.14, 92, 86),
      makeEntry(19, 'hulkenberg', 'Nico Hülkenberg', 'HUL', 2026, -0.14, -0.22, 93, 'audi', 'Audi', 2026, 'Audi R26', 0.22, 90, 87),
      makeEntry(20, 'bortoleto', 'Gabriel Bortoleto', 'BOR', 2026, -0.02, -0.08, 88, 'audi', 'Audi', 2026, 'Audi R26', 0.22, 90, 87),
      makeEntry(21, 'bottas', 'Valtteri Bottas', 'BOT', 2026, -0.12, -0.08, 93, 'cadillac', 'Cadillac', 2026, 'Cadillac V-Series F1', 0.38, 88, 86),
      makeEntry(22, 'perez', 'Sergio Pérez', 'PER', 2026, -0.10, -0.16, 90, 'cadillac', 'Cadillac', 2026, 'Cadillac V-Series F1', 0.38, 88, 91),
    ],
  },
  {
    id: 'turbo_1988',
    label: '1988 Turbo Showdown (10 Cars)',
    description: 'Senna vs Prost in the legendary McLaren MP4/4 against Ferrari, Benetton, Lotus, and Williams.',
    defaultCircuitId: 'suzuka',
    entries: [
      makeEntry(1, 'senna', 'Ayrton Senna', 'SEN', 1988, -0.52, -0.60, 93, 'mclaren', 'McLaren', 1988, 'McLaren MP4/4', -0.58, 88, 88),
      makeEntry(2, 'prost', 'Alain Prost', 'PRO', 1988, -0.46, -0.24, 98, 'mclaren', 'McLaren', 1988, 'McLaren MP4/4', -0.58, 90, 96),
      makeEntry(3, 'berger', 'Gerhard Berger', 'BER', 1988, -0.24, -0.18, 90, 'ferrari', 'Ferrari', 1988, 'Ferrari F1/87/88C', -0.18, 83, 86),
      makeEntry(4, 'alboreto', 'Michele Alboreto', 'ALB', 1988, -0.16, -0.15, 90, 'ferrari', 'Ferrari', 1988, 'Ferrari F1/87/88C', -0.18, 82, 86),
      makeEntry(5, 'boutsen', 'Thierry Boutsen', 'BOU', 1988, -0.12, -0.22, 92, 'benetton', 'Benetton', 1988, 'Benetton B188', -0.02, 85, 88),
      makeEntry(6, 'nannini', 'Alessandro Nannini', 'NAN', 1988, -0.10, -0.20, 88, 'benetton', 'Benetton', 1988, 'Benetton B188', -0.02, 84, 86),
      makeEntry(7, 'piquet', 'Nelson Piquet', 'PIQ', 1988, -0.22, -0.16, 91, 'team_lotus', 'Team Lotus', 1988, 'Lotus 100T', 0.08, 81, 86),
      makeEntry(8, 'mansell', 'Nigel Mansell', 'MAN', 1988, -0.30, -0.26, 86, 'williams', 'Williams', 1988, 'Williams FW12', 0.14, 72, 84),
      makeEntry(9, 'patrese', 'Riccardo Patrese', 'PAT', 1988, -0.12, -0.12, 90, 'williams', 'Williams', 1988, 'Williams FW12', 0.14, 76, 85),
      makeEntry(10, 'capelli', 'Ivan Capelli', 'CAP', 1988, -0.08, -0.10, 87, 'march', 'March', 1988, 'March 881', 0.18, 80, 86),
    ],
  },
];
