import { useMemo } from 'react';
import { getDrill } from '../../data/drills';
import { parseRhythmId } from '../../music/gen/rhythm';
import { parseSightId } from '../../music/gen/sightReading';
import { buildSong } from '../../music/song';
import { go, goUp } from '../../router';
import { recordDrill } from '../../store/drills';
import { recordPractice } from '../../store/progress';
import { Empty, TopBar } from '../kit';
import { PlayerView } from '../PlayerView';

/** Odtwarzacz ćwiczeń generowanych: technika, a vista i rytm. */
export function DrillScreen({ id }: { id: string }) {
  const drill = getDrill(id);
  const song = useMemo(() => (drill ? buildSong(drill.def) : null), [drill]);
  if (!drill || !song) {
    return (
      <div className="screen">
        <TopBar title="Ćwiczenie" onBack={() => goUp('/trening')} />
        <div className="body" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Empty mood="sad" title="Nie znaleziono ćwiczenia">
            <button className="btn primary" style={{ marginTop: '0.6rem' }} onClick={() => go('/trening')}>
              Trening
            </button>
          </Empty>
        </div>
      </div>
    );
  }
  const { def } = drill;
  const gen = parseSightId(id) ?? parseRhythmId(id);
  // Plan dnia rozpoznaje ćwiczenie po jego id (technika) albo po wspólnym id gry (a vista).
  const practiceId = drill.family === 'technika' ? id : drill.family === 'a-vista' ? 'gra:a-vista' : undefined;
  return (
    <PlayerView
      key={id}
      song={song}
      title={def.title}
      subtitle={drill.badge}
      initial={drill.initial}
      intro={{ heading: def.title, badge: drill.badge, text: drill.text, tips: drill.tips }}
      practiceId={practiceId}
      onResult={(r) => {
        // Czas zapisujemy tutaj z id; `recordDrill` dostaje 0 s, żeby nie doliczyć go dwa razy.
        recordDrill(id, drill.family, gen?.level ?? 0, gen?.seed ?? 0, { ...r, seconds: 0 });
        if (r.seconds >= 5) recordPractice(Math.round(r.seconds), practiceId);
      }}
      onExit={() => goUp(drill.parent)}
      next={drill.next ? { label: drill.next.label, go: () => go(`/cwiczenie/${drill.next!.id}`, true) } : undefined}
    />
  );
}
