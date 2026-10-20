import { useMemo } from 'react';
import { getDrill } from '../../data/drills';
import { parseRhythmId } from '../../music/gen/rhythm';
import { parseSightId } from '../../music/gen/sightReading';
import { buildSong } from '../../music/song';
import { go, goUp } from '../../router';
import { recordDrill } from '../../store/drills';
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
  return (
    <PlayerView
      key={id}
      song={song}
      title={def.title}
      subtitle={drill.badge}
      initial={drill.initial}
      intro={{ heading: def.title, badge: drill.badge, text: drill.text, tips: drill.tips }}
      onResult={(r) => recordDrill(id, drill.family, gen?.level ?? 0, gen?.seed ?? 0, r)}
      onExit={() => goUp(drill.parent)}
      next={drill.next ? { label: drill.next.label, go: () => go(`/cwiczenie/${drill.next!.id}`, true) } : undefined}
    />
  );
}
