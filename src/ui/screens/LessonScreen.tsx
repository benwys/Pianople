import { useMemo } from 'react';
import { findLesson, nextLesson, resolveSongDef } from '../../data/curriculum';
import { buildSong } from '../../music/song';
import { go, goUp } from '../../router';
import { isLessonUnlocked, progressStore, recordLesson } from '../../store/progress';
import { settingsStore } from '../../store/settings';
import { Empty, TopBar } from '../kit';
import { PlayerView } from '../PlayerView';

export function LessonScreen({ id }: { id: string }) {
  const found = findLesson(id);
  const song = useMemo(() => (found ? buildSong(resolveSongDef(found.lesson)) : null), [found]);
  if (!found || !song) {
    return (
      <div className="screen">
        <TopBar title="Lekcja" onBack={() => goUp('/sciezka')} />
        <div className="body" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Empty mood="sad" title="Nie znaleziono lekcji">
            <button className="btn primary" style={{ marginTop: '0.6rem' }} onClick={() => go('/sciezka')}>
              Ścieżka nauki
            </button>
          </Empty>
        </div>
      </div>
    );
  }
  const { stage, lesson } = found;
  const nx = nextLesson(id);
  const hands = lesson.hands ?? (song.hands.length > 1 ? 'both' : song.hands[0]);
  const idx = stage.lessons.findIndex((l) => l.id === id);
  const locked = !isLessonUnlocked(progressStore.get(), id);
  const settings = settingsStore.get();

  return (
    <PlayerView
      key={id}
      song={song}
      title={lesson.title}
      subtitle={`Etap ${stage.n}: ${stage.title} · ${lesson.kind === 'piece' ? 'utwór końcowy' : `ćwiczenie ${idx + 1}`}`}
      initial={{
        hands,
        mode: lesson.mode ?? 'wait',
        tempo: lesson.tempo ?? (lesson.mode === 'tempo' ? 0.85 : 1),
        view: lesson.view ?? 'falling',
        labels: lesson.labels ?? settings.showLabels,
      }}
      intro={{
        heading: lesson.title,
        text: (locked ? 'Ta lekcja jest jeszcze zablokowana — możesz ją przećwiczyć, ale najpierw zalicz poprzednią. ' : '') + lesson.intro,
        tips: [...(lesson.plan ? [`Plan pracy: ${lesson.plan}`] : []), ...(lesson.tips ?? [])],
        badge: lesson.kind === 'piece' ? `Utwór końcowy etapu ${stage.n}` : `Etap ${stage.n} · ćwiczenie ${idx + 1} z ${stage.lessons.length - 1}`,
      }}
      onResult={(r) => recordLesson(id, r)}
      onExit={() => goUp('/sciezka')}
      next={nx ? { label: nx.stage.id !== stage.id ? `Etap ${nx.stage.n}` : 'Dalej', go: () => go(`/lekcja/${nx.lesson.id}`, true) } : undefined}
    />
  );
}
