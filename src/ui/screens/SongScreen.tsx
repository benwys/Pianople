import { useMemo } from 'react';
import { STAGES } from '../../data/curriculum';
import { packsStore } from '../../data/packs';
import { difficultyOf, getSongDef, LEVELS } from '../../data/songs';
import { barRange } from '../../music/bars';
import { buildSong } from '../../music/song';
import { buildStepPlan } from '../../music/stepPlan';
import { noteName } from '../../music/theory';
import { go, goUp } from '../../router';
import { planProgress, plansStore } from '../../store/plans';
import { recordSong } from '../../store/progress';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { Icon } from '../Icons';
import { Empty, TopBar } from '../kit';
import { PlayerView } from '../PlayerView';
import { formatDuration } from '../format';
import './plan.css';

export function SongScreen({ id }: { id: string }) {
  const settings = useStore(settingsStore);
  useStore(plansStore);
  const packs = useStore(packsStore);
  const def = getSongDef(id);
  const song = useMemo(() => (def ? buildSong(def) : null), [def]);
  const plan = useMemo(() => (song ? buildStepPlan(song) : null), [song]);
  if (!def || !song) {
    return (
      <div className="screen">
        <TopBar title="Utwór" onBack={() => goUp('/biblioteka')} />
        <div className="body" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {/* utwór z pakietu może jeszcze dojść z serwera */}
          {packs.status === 'ready' && (
            <Empty mood="sad" title="Nie znaleziono utworu">
              <button className="btn primary" style={{ marginTop: '0.6rem' }} onClick={() => go('/biblioteka')}>
                Biblioteka
              </button>
            </Empty>
          )}
        </div>
      </div>
    );
  }
  const stage = STAGES.find((s) => s.lessons.some((l) => l.song === id && l.kind === 'piece'));
  const st = song.stats;
  const nm = (m: number) => noteName(m, { system: settings.naming, octave: true });
  const info = [
    `${def.composer}${def.original ? ` · ${def.original}` : ''}`,
    `${def.keyName}, metrum ${def.timeSig.join('/')}, ${def.bpm} BPM, ${formatDuration(st.seconds)}`,
    `Zakres ${nm(song.range[0])}–${nm(song.range[1])}, ${st.noteCount} dźwięków, do ${st.maxChord} naraz`,
  ];
  const src = def.source;
  if (src) {
    const lic = src.license === 'opracowanie własne' ? 'opracowanie Pianople' : src.license === 'domena publiczna' ? 'domena publiczna' : `licencja ${src.license}`;
    info.push(`Nuty: ${src.ref}${src.changes ? ` (${src.changes})` : ''} — ${lic}.`);
  }
  const skills = def.skills?.length ? `Ćwiczysz: ${def.skills.join(', ')}.` : '';
  const levelLine = `Poziom ${def.level} (${LEVELS[def.level].name}) · trudność ${difficultyOf(id)}/100`;
  const bars = barRange(song);
  const barCount = bars.last - bars.first + 1;
  const prog = plan ? planProgress(id, plan) : null;
  const planLink =
    plan && prog && barCount >= 4 ? (
      <button className="btn sm ghost kp-intro-link" onClick={() => go(`/plan/${id}`)}>
        <Icon name="path" /> Krok po kroku · {prog.done}/{prog.total}
      </button>
    ) : undefined;

  return (
    <PlayerView
      key={id}
      song={song}
      title={def.title}
      subtitle={def.composer}
      initial={{ hands: song.hands.length > 1 ? 'both' : song.hands[0], mode: 'wait', tempo: def.level >= 4 ? 0.8 : 1, view: settings.lastView, labels: settings.showLabels && def.level <= 3 }}
      intro={{
        heading: def.title,
        badge: levelLine,
        text: [def.description, skills].filter(Boolean).join(' '),
        tips: [...info, ...(stage ? [`Utwór końcowy etapu ${stage.n} ścieżki nauki („${stage.title}”).`] : [])],
      }}
      introExtra={planLink}
      onResult={(r, cfg) => recordSong(id, cfg.hands, r)}
      onExit={() => goUp('/biblioteka')}
    />
  );
}
