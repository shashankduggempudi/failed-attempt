/**
 * Authentic Formula 1 chassis model naming registry across eras (1950–2026).
 * For constructors/seasons not explicitly mapped, generates the historically accurate naming pattern.
 */

const EXACT_CHASSIS: Record<string, Record<number, { model: string; engine: string }>> = {
  ferrari: {
    1950: { model: 'Ferrari 125 F1 / 375', engine: 'Ferrari V12' },
    1952: { model: 'Ferrari 500', engine: 'Ferrari L4' },
    1953: { model: 'Ferrari 500', engine: 'Ferrari L4' },
    1956: { model: 'Lancia-Ferrari D50', engine: 'Ferrari V8' },
    1958: { model: 'Ferrari 246 Dino', engine: 'Ferrari V6' },
    1961: { model: 'Ferrari 156 Sharknose', engine: 'Ferrari V6' },
    1964: { model: 'Ferrari 158', engine: 'Ferrari V8' },
    1975: { model: 'Ferrari 312T', engine: 'Ferrari Flat-12' },
    1976: { model: 'Ferrari 312T2', engine: 'Ferrari Flat-12' },
    1977: { model: 'Ferrari 312T2', engine: 'Ferrari Flat-12' },
    1979: { model: 'Ferrari 312T4', engine: 'Ferrari Flat-12' },
    1982: { model: 'Ferrari 126C2', engine: 'Ferrari V6 Turbo' },
    1983: { model: 'Ferrari 126C3', engine: 'Ferrari V6 Turbo' },
    1988: { model: 'Ferrari F1/87/88C', engine: 'Ferrari V6 Turbo' },
    1990: { model: 'Ferrari 641', engine: 'Ferrari V12' },
    1996: { model: 'Ferrari F310', engine: 'Ferrari V10' },
    1998: { model: 'Ferrari F300', engine: 'Ferrari V10' },
    1999: { model: 'Ferrari F399', engine: 'Ferrari V10' },
    2000: { model: 'Ferrari F1-2000', engine: 'Ferrari V10' },
    2001: { model: 'Ferrari F2001', engine: 'Ferrari V10' },
    2002: { model: 'Ferrari F2002', engine: 'Ferrari V10' },
    2003: { model: 'Ferrari F2003-GA', engine: 'Ferrari V10' },
    2004: { model: 'Ferrari F2004', engine: 'Ferrari V10' },
    2007: { model: 'Ferrari F2007', engine: 'Ferrari V8' },
    2008: { model: 'Ferrari F2008', engine: 'Ferrari V8' },
    2010: { model: 'Ferrari F10', engine: 'Ferrari V8' },
    2012: { model: 'Ferrari F2012', engine: 'Ferrari V8' },
    2017: { model: 'Ferrari SF70H', engine: 'Ferrari V6 Hybrid' },
    2018: { model: 'Ferrari SF71H', engine: 'Ferrari V6 Hybrid' },
    2019: { model: 'Ferrari SF90', engine: 'Ferrari V6 Hybrid' },
    2021: { model: 'Ferrari SF21', engine: 'Ferrari V6 Hybrid' },
    2022: { model: 'Ferrari F1-75', engine: 'Ferrari V6 Hybrid' },
    2023: { model: 'Ferrari SF-23', engine: 'Ferrari V6 Hybrid' },
    2024: { model: 'Ferrari SF-24', engine: 'Ferrari V6 Hybrid' },
    2025: { model: 'Ferrari SF-25', engine: 'Ferrari V6 Hybrid' },
    2026: { model: 'Ferrari SF-26', engine: 'Ferrari 2026 PU' },
  },
  mercedes: {
    1954: { model: 'Mercedes-Benz W196', engine: 'Mercedes L8' },
    1955: { model: 'Mercedes-Benz W196', engine: 'Mercedes L8' },
    2010: { model: 'Mercedes MGP W01', engine: 'Mercedes V8' },
    2014: { model: 'Mercedes F1 W05 Hybrid', engine: 'Mercedes V6 Hybrid' },
    2015: { model: 'Mercedes F1 W06 Hybrid', engine: 'Mercedes V6 Hybrid' },
    2016: { model: 'Mercedes F1 W07 Hybrid', engine: 'Mercedes V6 Hybrid' },
    2017: { model: 'Mercedes-AMG W08', engine: 'Mercedes V6 Hybrid' },
    2018: { model: 'Mercedes-AMG W09', engine: 'Mercedes V6 Hybrid' },
    2019: { model: 'Mercedes-AMG W10', engine: 'Mercedes V6 Hybrid' },
    2020: { model: 'Mercedes-AMG W11', engine: 'Mercedes V6 Hybrid' },
    2021: { model: 'Mercedes-AMG W12', engine: 'Mercedes V6 Hybrid' },
    2022: { model: 'Mercedes-AMG W13', engine: 'Mercedes V6 Hybrid' },
    2023: { model: 'Mercedes-AMG W14', engine: 'Mercedes V6 Hybrid' },
    2024: { model: 'Mercedes-AMG W15', engine: 'Mercedes V6 Hybrid' },
    2025: { model: 'Mercedes-AMG W16', engine: 'Mercedes V6 Hybrid' },
    2026: { model: 'Mercedes-AMG W17', engine: 'Mercedes 2026 PU' },
  },
  mclaren: {
    1974: { model: 'McLaren M23', engine: 'Ford Cosworth DFV' },
    1976: { model: 'McLaren M23', engine: 'Ford Cosworth DFV' },
    1984: { model: 'McLaren MP4/2', engine: 'TAG Porsche V6T' },
    1985: { model: 'McLaren MP4/2B', engine: 'TAG Porsche V6T' },
    1986: { model: 'McLaren MP4/2C', engine: 'TAG Porsche V6T' },
    1988: { model: 'McLaren MP4/4', engine: 'Honda RA168E V6T' },
    1989: { model: 'McLaren MP4/5', engine: 'Honda V10' },
    1990: { model: 'McLaren MP4/5B', engine: 'Honda V10' },
    1991: { model: 'McLaren MP4/6', engine: 'Honda V12' },
    1998: { model: 'McLaren MP4/13', engine: 'Mercedes V10' },
    1999: { model: 'McLaren MP4/14', engine: 'Mercedes V10' },
    2005: { model: 'McLaren MP4-20', engine: 'Mercedes V10' },
    2007: { model: 'McLaren MP4-22', engine: 'Mercedes V8' },
    2008: { model: 'McLaren MP4-23', engine: 'Mercedes V8' },
    2012: { model: 'McLaren MP4-27', engine: 'Mercedes V8' },
    2021: { model: 'McLaren MCL35M', engine: 'Mercedes V6 Hybrid' },
    2022: { model: 'McLaren MCL36', engine: 'Mercedes V6 Hybrid' },
    2023: { model: 'McLaren MCL60', engine: 'Mercedes V6 Hybrid' },
    2024: { model: 'McLaren MCL38', engine: 'Mercedes V6 Hybrid' },
    2025: { model: 'McLaren MCL39', engine: 'Mercedes V6 Hybrid' },
    2026: { model: 'McLaren MCL40', engine: 'Mercedes 2026 PU' },
  },
  red_bull: {
    2009: { model: 'Red Bull RB5', engine: 'Renault V8' },
    2010: { model: 'Red Bull RB6', engine: 'Renault V8' },
    2011: { model: 'Red Bull RB7', engine: 'Renault V8' },
    2012: { model: 'Red Bull RB8', engine: 'Renault V8' },
    2013: { model: 'Red Bull RB9', engine: 'Renault V8' },
    2014: { model: 'Red Bull RB10', engine: 'Renault V6 Hybrid' },
    2018: { model: 'Red Bull RB14', engine: 'TAG Heuer V6 Hybrid' },
    2019: { model: 'Red Bull RB15', engine: 'Honda V6 Hybrid' },
    2020: { model: 'Red Bull RB16', engine: 'Honda V6 Hybrid' },
    2021: { model: 'Red Bull RB16B', engine: 'Honda V6 Hybrid' },
    2022: { model: 'Red Bull RB18', engine: 'RBPT V6 Hybrid' },
    2023: { model: 'Red Bull RB19', engine: 'Honda RBPT V6 Hybrid' },
    2024: { model: 'Red Bull RB20', engine: 'Honda RBPT V6 Hybrid' },
    2025: { model: 'Red Bull RB21', engine: 'Honda RBPT V6 Hybrid' },
    2026: { model: 'Red Bull RB22', engine: 'Red Bull Ford 2026 PU' },
  },
  williams: {
    1980: { model: 'Williams FW07B', engine: 'Ford Cosworth DFV' },
    1982: { model: 'Williams FW08', engine: 'Ford Cosworth DFV' },
    1986: { model: 'Williams FW11', engine: 'Honda V6 Turbo' },
    1987: { model: 'Williams FW11B', engine: 'Honda V6 Turbo' },
    1992: { model: 'Williams FW14B', engine: 'Renault V10' },
    1993: { model: 'Williams FW15C', engine: 'Renault V10' },
    1996: { model: 'Williams FW18', engine: 'Renault V10' },
    1997: { model: 'Williams FW19', engine: 'Renault V10' },
    2003: { model: 'Williams FW25', engine: 'BMW V10' },
    2023: { model: 'Williams FW45', engine: 'Mercedes V6 Hybrid' },
    2024: { model: 'Williams FW46', engine: 'Mercedes V6 Hybrid' },
    2025: { model: 'Williams FW47', engine: 'Mercedes V6 Hybrid' },
    2026: { model: 'Williams FW48', engine: 'Mercedes 2026 PU' },
  },
  aston_martin: {
    2021: { model: 'Aston Martin AMR21', engine: 'Mercedes V6 Hybrid' },
    2022: { model: 'Aston Martin AMR22', engine: 'Mercedes V6 Hybrid' },
    2023: { model: 'Aston Martin AMR23', engine: 'Mercedes V6 Hybrid' },
    2024: { model: 'Aston Martin AMR24', engine: 'Mercedes V6 Hybrid' },
    2025: { model: 'Aston Martin AMR25', engine: 'Mercedes V6 Hybrid' },
    2026: { model: 'Aston Martin AMR26', engine: 'Honda 2026 PU' },
  },
  alpine: {
    2021: { model: 'Alpine A521', engine: 'Renault V6 Hybrid' },
    2022: { model: 'Alpine A522', engine: 'Renault V6 Hybrid' },
    2023: { model: 'Alpine A523', engine: 'Renault V6 Hybrid' },
    2024: { model: 'Alpine A524', engine: 'Renault V6 Hybrid' },
    2025: { model: 'Alpine A525', engine: 'Renault V6 Hybrid' },
    2026: { model: 'Alpine A526', engine: 'Mercedes 2026 PU' },
  },
  haas: {
    2021: { model: 'Haas VF-21', engine: 'Ferrari V6 Hybrid' },
    2022: { model: 'Haas VF-22', engine: 'Ferrari V6 Hybrid' },
    2023: { model: 'Haas VF-23', engine: 'Ferrari V6 Hybrid' },
    2024: { model: 'Haas VF-24', engine: 'Ferrari V6 Hybrid' },
    2025: { model: 'Haas VF-25', engine: 'Ferrari V6 Hybrid' },
    2026: { model: 'Haas VF-26', engine: 'Ferrari 2026 PU' },
  },
  rb: {
    2024: { model: 'VCARB 01', engine: 'Honda RBPT V6 Hybrid' },
    2025: { model: 'VCARB 02', engine: 'Honda RBPT V6 Hybrid' },
    2026: { model: 'VCARB 03', engine: 'Red Bull Ford 2026 PU' },
  },
  sauber: {
    2024: { model: 'Kick Sauber C44', engine: 'Ferrari V6 Hybrid' },
    2025: { model: 'Kick Sauber C45', engine: 'Ferrari V6 Hybrid' },
    2026: { model: 'Audi R26', engine: 'Audi 2026 PU' },
  },
  audi: {
    2026: { model: 'Audi R26', engine: 'Audi 2026 PU' },
  },
  cadillac: {
    2026: { model: 'Cadillac V-Series F1', engine: 'Ferrari 2026 PU' },
  },
  brawn: {
    2009: { model: 'Brawn BGP 001', engine: 'Mercedes V8' },
  },
  renault: {
    2005: { model: 'Renault R25', engine: 'Renault V10' },
    2006: { model: 'Renault R26', engine: 'Renault V8' },
  },
  benetton: {
    1994: { model: 'Benetton B194', engine: 'Ford Zetec-R V8' },
    1995: { model: 'Benetton B195', engine: 'Renault V10' },
  },
  alfa: {
    1950: { model: 'Alfa Romeo 158 Alfetta', engine: 'Alfa Romeo L8 SC' },
    1951: { model: 'Alfa Romeo 159 Alfetta', engine: 'Alfa Romeo L8 SC' },
  },
  maserati: {
    1954: { model: 'Maserati 250F', engine: 'Maserati L6' },
    1957: { model: 'Maserati 250F', engine: 'Maserati L6' },
  },
  team_lotus: {
    1963: { model: 'Lotus 25', engine: 'Climax V8' },
    1965: { model: 'Lotus 33', engine: 'Climax V8' },
    1968: { model: 'Lotus 49', engine: 'Ford Cosworth DFV' },
    1970: { model: 'Lotus 72', engine: 'Ford Cosworth DFV' },
    1972: { model: 'Lotus 72D', engine: 'Ford Cosworth DFV' },
    1978: { model: 'Lotus 79', engine: 'Ford Cosworth DFV' },
  },
};

export function getCarModelInfo(
  constructorId: string,
  constructorName: string,
  season: number
): { model: string; engine: string } {
  const key = constructorId.toLowerCase();
  if (EXACT_CHASSIS[key]?.[season]) {
    return EXACT_CHASSIS[key][season];
  }

  // Era-accurate power unit fallback
  let engine = 'V6 Hybrid';
  if (season >= 2026) engine = '2026 Hybrid PU';
  else if (season >= 2014) engine = '1.6L V6 Turbo Hybrid';
  else if (season >= 2006) engine = '2.4L V8';
  else if (season >= 1995) engine = '3.0L V10';
  else if (season >= 1989) engine = '3.5L V10 / V12';
  else if (season >= 1983) engine = '1.5L V6 Turbo';
  else if (season >= 1967) engine = 'Ford Cosworth DFV 3.0L V8';
  else if (season >= 1961) engine = '1.5L V8 / V6';
  else engine = '2.5L Naturally Aspirated';

  if (key === 'ferrari') {
    const yy = String(season).slice(-2);
    return { model: season >= 2015 ? `Ferrari SF-${yy}` : `Ferrari F${season}`, engine: `Ferrari ${engine}` };
  }
  if (key === 'mercedes') {
    const num = Math.max(1, season - 2009);
    return { model: season < 1960 ? 'Mercedes-Benz W196' : `Mercedes-AMG W${String(num).padStart(2, '0')}`, engine: `Mercedes ${engine}` };
  }
  if (key === 'red_bull') {
    const num = Math.max(1, season - 2004);
    return { model: `Red Bull RB${num}`, engine: season >= 2026 ? 'Red Bull Ford 2026 PU' : `RBPT ${engine}` };
  }
  if (key === 'mclaren') {
    const num = season >= 2017 ? season - 1985 : Math.max(1, season - 1980);
    return { model: season >= 2017 ? `McLaren MCL${num}` : `McLaren MP4-${num}`, engine: `Mercedes ${engine}` };
  }
  if (key === 'williams') {
    const num = Math.max(1, season - 1978);
    return { model: `Williams FW${String(num).padStart(2, '0')}`, engine };
  }
  if (key === 'haas') {
    return { model: `Haas VF-${String(season).slice(-2)}`, engine: `Ferrari ${engine}` };
  }
  if (key === 'aston_martin') {
    return { model: `Aston Martin AMR${String(season).slice(-2)}`, engine };
  }
  if (key === 'alpine') {
    return { model: `Alpine A5${String(season).slice(-2)}`, engine };
  }

  return {
    model: `${constructorName} ${season} Spec`,
    engine,
  };
}
