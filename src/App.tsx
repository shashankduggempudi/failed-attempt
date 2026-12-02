import React, { useCallback, useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import type { DriverProfile, TeamPalette } from './types/f1';
import { DEFAULT_PALETTE, QUICK_TEAM_THEMES } from './data/teamColors';
import { ArchiveView } from './components/ArchiveView';
import { DriversView } from './components/DriversView';
import { TeamsView } from './components/TeamsView';
import { SimulatorView } from './components/SimulatorView';

type TabId = 'archive' | 'drivers' | 'teams' | 'simulator';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('archive');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [teamPalette, setTeamPalette] = useState<TeamPalette>(DEFAULT_PALETTE);

  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [selectedConstructorId, setSelectedConstructorId] = useState<string | null>(null);
  const [compareSeasonInitial, setCompareSeasonInitial] = useState<number | null>(null);
  const [injectedSimDriver, setInjectedSimDriver] = useState<DriverProfile | null>(null);

  // Sync `.dark` class and dynamic team accent CSS variables onto root document element
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const activeHex = theme === 'dark' ? teamPalette.accent : teamPalette.accentLight;
    root.style.setProperty('--team-accent', activeHex);
    root.style.setProperty('--team-accent-fg', theme === 'dark' ? teamPalette.accentFg : '#ffffff');
  }, [theme, teamPalette]);

  const handleOpenDriver = useCallback((driverId: string | null) => {
    setSelectedDriverId(driverId);
    if (driverId) {
      setActiveTab('drivers');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleOpenConstructor = useCallback((constructorId: string | null) => {
    setSelectedConstructorId(constructorId);
    if (constructorId) {
      setCompareSeasonInitial(null);
      setActiveTab('teams');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleCompareSeasonCars = useCallback((season: number) => {
    setSelectedConstructorId(null);
    setCompareSeasonInitial(season);
    setActiveTab('teams');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAddDriverToSim = useCallback((profile: DriverProfile) => {
    setInjectedSimDriver(profile);
    setActiveTab('simulator');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleNavClick = (tab: TabId) => {
    setActiveTab(tab);
    if (tab === 'drivers') setSelectedDriverId(null);
    if (tab === 'teams') {
      setSelectedConstructorId(null);
      setCompareSeasonInitial(null);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-xs border-b border-line">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => handleNavClick('archive')}
            className="font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
          >
            Apex Telemetry
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav aria-label="Primary" className="flex items-center gap-5 sm:gap-7 overflow-x-auto">
            {(
              [
                ['archive', 'Archive'],
                ['drivers', 'Drivers'],
                ['teams', 'Teams'],
                ['simulator', 'Simulator'],
              ] as const
            ).map(([id, label]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleNavClick(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative h-14 inline-flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-ink' : 'text-muted hover:text-ink'
                  }`}
                >
                  {label}
                  {active && (
                    <span
                      className="absolute bottom-0 left-0 right-0 h-0.5"
                      style={{ backgroundColor: 'var(--team-accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary utility button (Dark / Light mode switch) */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="h-9 px-3.5 rounded-md border border-line bg-elevated hover:bg-canvas text-xs font-medium text-ink inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Team Color Accent Bar (outside Top Bar) */}
      <div className="border-b border-line bg-surface/60">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-4 overflow-x-auto">
          <div className="flex items-center gap-2 text-xs text-muted whitespace-nowrap shrink-0">
            <span>Team Accent</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-ink">{teamPalette.name}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0" role="group" aria-label="Select team color scheme">
            {QUICK_TEAM_THEMES.map((pal) => {
              const isSelected = teamPalette.id === pal.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() => setTeamPalette(pal)}
                  aria-label={`${pal.name} color scheme`}
                  title={pal.name}
                  className={`w-5 h-5 rounded-sm transition-transform cursor-pointer flex items-center justify-center ${
                    isSelected ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface scale-105' : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: pal.accent }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content Stage */}
      <main className="flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'archive' && (
          <ArchiveView
            onSelectDriver={handleOpenDriver}
            onSelectConstructor={handleOpenConstructor}
            onCompareSeasonCars={handleCompareSeasonCars}
          />
        )}

        {activeTab === 'drivers' && (
          <DriversView
            selectedDriverId={selectedDriverId}
            onSelectDriver={handleOpenDriver}
            onSelectConstructor={handleOpenConstructor}
            onTeamPaletteChange={setTeamPalette}
            onAddDriverToSim={handleAddDriverToSim}
          />
        )}

        {activeTab === 'teams' && (
          <TeamsView
            selectedConstructorId={selectedConstructorId}
            compareSeasonInitial={compareSeasonInitial}
            onSelectConstructor={handleOpenConstructor}
            onSelectDriver={handleOpenDriver}
            onTeamPaletteChange={setTeamPalette}
          />
        )}

        {activeTab === 'simulator' && (
          <SimulatorView
            injectedDriver={injectedSimDriver}
            onConsumeInjectedDriver={() => setInjectedSimDriver(null)}
            onSelectDriver={handleOpenDriver}
          />
        )}
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-line bg-surface/50 mt-8">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-subtle">
          <span>Apex Telemetry · Formula 1 Historical Archive & Race Simulator (1950–2026)</span>
          <span>Official Ergast / Jolpica-F1 & OpenF1 Telemetry Data</span>
        </div>
      </footer>
    </div>
  );
}
