import { findLesson } from '../../data/curriculum';
import { RHYTHM_LEVELS, rhythmId } from '../../music/gen/rhythm';
import { SIGHT_LEVELS, sightId, type SightLevel } from '../../music/gen/sightReading';
import type { RhythmLevel } from '../../music/gen/rhythm';
import { go, goUp } from '../../router';
import { drillsStore, levelKey, nextSeed } from '../../store/drills';
import { nextLessonId, progressStore } from '../../store/progress';
import { persistentStore, useStore } from '../../store/store';
import { Icon } from '../Icons';
import { Seg, TopBar } from '../kit';
import { MicChip } from '../MicChip';
import './drills.css';

type Mode = 'a-vista' | 'rytm';

const choiceStore = persistentStore<{ mode: Mode; level: number }>('pianople.sight.v1', { mode: 'a-vista', level: 1 });

export function SightReadingScreen() {
  const choice = useStore(choiceStore);
  const drills = useStore(drillsStore);
  const progress = useStore(progressStore);
  const levels = choice.mode === 'a-vista' ? SIGHT_LEVELS : RHYTHM_LEVELS;
  const level = Math.max(1, Math.min(Math.round(choice.level) || 1, levels.length));
  const stage = findLesson(nextLessonId(progress))?.stage.n ?? 1;
  const recommended = [...levels].reverse().find((l) => l.fromStage <= stage)?.level ?? 1;
  const stat = drills.levels[levelKey(choice.mode, level)];

  const start = (seed: number) => {
    const id = choice.mode === 'a-vista' ? sightId(level as SightLevel, seed) : rhythmId(level as RhythmLevel, seed);
    go(`/cwiczenie/${id}`);
  };

  return (
    <div className="screen drill-screen">
      <TopBar title="Czytanie a vista" sub="Za każdym razem nowe nuty — czytasz, a nie grasz z pamięci" onBack={() => goUp('/trening')}>
        <MicChip compact />
      </TopBar>
      <div className="sr-body">
        <div className="sr-top">
          <Seg
            value={choice.mode}
            onChange={(mode) => choiceStore.set({ mode, level: Math.min(choice.level, (mode === 'a-vista' ? SIGHT_LEVELS : RHYTHM_LEVELS).length) })}
            label="Rodzaj ćwiczenia"
            options={[
              { v: 'a-vista', label: 'Melodia', icon: 'staff' },
              { v: 'rytm', label: 'Rytm', icon: 'metronome' },
            ]}
          />
          <span className="sr-stage faint">
            Jesteś na etapie {stage} · polecany poziom {recommended}
          </span>
        </div>
        <div className="sr-levels" role="radiogroup" aria-label="Poziom">
          {levels.map((l, i) => {
            const s = drills.levels[levelKey(choice.mode, l.level)];
            const on = l.level === level;
            return (
              <button
                key={l.level}
                role="radio"
                aria-checked={on}
                className={`sr-level enter ${on ? 'on' : ''} ${l.level === recommended ? 'rec' : ''}`}
                style={{ ['--i' as string]: i }}
                onClick={() => choiceStore.set({ level: l.level })}
              >
                <span className="sr-level-num num">{l.level}</span>
                <span className="sr-level-title">{l.title}</span>
                <span className="sr-level-desc clamp-3">{l.desc}</span>
                <span className="sr-level-meta label">
                  od etapu {l.fromStage}
                  {s ? ` · ${s.plays}× · ${Math.round((s.sum / s.plays) * 100)}%` : ''}
                </span>
              </button>
            );
          })}
        </div>
        <div className="sr-bar">
          <p className="sr-hint clamp-2">
            {choice.mode === 'a-vista'
              ? 'Przejrzyj nuty przed startem: tonacja, metrum, pierwszy dźwięk. Potem graj w tempie i nie zatrzymuj się po pomyłce.'
              : 'Jeden dźwięk, różne rytmy. Licz na głos i trzymaj pauzy tak samo dokładnie jak nuty.'}
          </p>
          {stat && (
            <button className="btn ghost" onClick={() => start(stat.seed)}>
              <Icon name="restart" /> Powtórz ostatnie
            </button>
          )}
          <button className="btn primary big sr-start" onClick={() => start(nextSeed(choice.mode, level))}>
            <Icon name="play" /> Nowe ćwiczenie
          </button>
        </div>
      </div>
    </div>
  );
}
