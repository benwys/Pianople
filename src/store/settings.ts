import type { NamingSystem } from '../music/theory';
import type { StoreSchema } from './schema';
import { persistentStore } from './store';

export interface Settings {
  naming: NamingSystem;
  showLabels: boolean;
  showFingers: boolean;
  sensitivity: number;
  a4: number;
  latencyMs: number;
  metronome: boolean;
  metronomeVolume: number;
  synthForMidi: boolean;
  unlockAll: boolean;
  micWanted: boolean;
  onboarded: boolean;
  /** Dzienny cel ćwiczeń w minutach (ekran startowy). */
  dailyGoalMin: number;
  /** Ostatnia wersja, której „Co nowego” użytkownik już widział (brak — sprzed wersji 0.2.0). */
  seenVersion?: string;
  /** Czas ostatniego eksportu kopii zapasowej (epoch ms). */
  lastBackupAt?: number;
  /** Automatyczne nagrania diagnostyczne ćwiczeń (src/ui/autoDiag.ts). */
  autoDiag: boolean;
  /** Ostatnio wybrany widok ćwiczenia — domyślny dla utworów, które nie mają własnego wyboru. */
  lastView: 'falling' | 'staff';
  /** „Powtarzaj: aż się uda” — po nieudanej próbie ćwiczenie zaczyna się od nowa. */
  repeatUntilPass: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  naming: 'pl',
  showLabels: true,
  showFingers: true,
  sensitivity: 0.5,
  a4: 440,
  latencyMs: 40,
  metronome: true,
  metronomeVolume: 0.6,
  synthForMidi: false,
  unlockAll: false,
  micWanted: true,
  onboarded: false,
  dailyGoalMin: 10,
  autoDiag: true,
  lastView: 'falling',
  repeatUntilPass: false,
};

export const settingsSchema: StoreSchema<Settings> = {
  key: 'pianople.settings.v1',
  version: 1,
  initial: DEFAULT_SETTINGS,
};

export const settingsStore = persistentStore(settingsSchema);
