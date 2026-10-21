import { useRef } from 'react';
import { KEYS, type KeyId } from '../../music/gen/keys';
import { TECH_KINDS, techId, techKind, type TechHands, type TechKind } from '../../music/gen/technique';
import { go, goUp } from '../../router';
import { drillsStore } from '../../store/drills';
import { persistentStore, useStore } from '../../store/store';
import { Icon, Stars } from '../Icons';
import { Group, Seg, TopBar, useFitLines } from '../kit';
import { MicChip } from '../MicChip';
import './drills.css';

const GROUPS: { id: 'pozycja' | 'gamy' | 'akordy'; label: string }[] = [
  { id: 'pozycja', label: 'Pozycja' },
  { id: 'gamy', label: 'Gamy' },
  { id: 'akordy', label: 'Akordy' },
];

const HAND_OPTIONS: { v: TechHands; label: string }[] = [
  { v: 'p', label: 'Prawa' },
  { v: 'l', label: 'Lewa' },
  { v: 'obie', label: 'Obie' },
];

/** Ostatni wybór na ekranie techniki (żeby „Wstecz” z ćwiczenia wracał do tego samego ustawienia). */
const choiceStore = persistentStore<{ kind: TechKind; key: KeyId; hands: TechHands }>('pianople.technique.v1', {
  kind: 'kroki',
  key: 'c-dur',
  hands: 'p',
});

export function TechniqueScreen() {
  const choice = useStore(choiceStore);
  const drills = useStore(drillsStore);
  const descRef = useRef<HTMLDivElement>(null);
  const descLines = useFitLines(descRef);
  const active = techKind(choice.kind)!;
  const key = active.keys.includes(choice.key) ? choice.key : active.keys[0];
  const hands = active.hands.includes(choice.hands) ? choice.hands : active.hands[0];
  const keyDef = KEYS.find((k) => k.id === key)!;
  const id = techId({ kind: active.id, key, hands });
  const best = drills.tech[id];
  const done = Object.keys(drills.tech).filter((k) => k.startsWith(`t-${active.id}-`)).length;
  const possible = active.keys.length * active.hands.length;

  const choose = (kind: TechKind) => {
    const k = techKind(kind)!;
    choiceStore.set({
      kind,
      key: k.keys.includes(choice.key) ? choice.key : k.keys[0],
      hands: k.hands.includes(choice.hands) ? choice.hands : k.hands[0],
    });
  };

  return (
    <div className="screen drill-screen">
      <TopBar title="Technika" sub="Rozgrzewka: pozycje, gamy, pasaże i kadencje" onBack={() => goUp('/trening')}>
        <MicChip compact />
      </TopBar>
      <div className="ds-body">
        <div className="ds-main">
          <Group label="Ćwiczenie" className="ds-group">
            <div className="ds-kinds">
              {GROUPS.map((g) => (
                <div key={g.id} className="ds-row">
                  <span className="label ds-row-label">{g.label}</span>
                  <div className="ds-chips">
                    {TECH_KINDS.filter((k) => k.group === g.id).map((k) => (
                      <button
                        key={k.id}
                        className={`ds-chip ${k.id === choice.kind ? 'on' : ''}`}
                        aria-pressed={k.id === choice.kind}
                        onClick={() => choose(k.id)}
                      >
                        {k.short}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Group>
          <Group label="Tonacja" className="ds-group">
            <div className="ds-kinds">
              {(['dur', 'moll'] as const).map((mode) => (
                <div key={mode} className="ds-row">
                  <span className="label ds-row-label">{mode}</span>
                  <div className="ds-chips ds-keys">
                    {KEYS.filter((k) => k.mode === mode).map((k) => {
                      const allowed = active.keys.includes(k.id);
                      return (
                        <button
                          key={k.id}
                          className={`ds-chip ds-key ${k.id === key ? 'on' : ''}`}
                          aria-pressed={k.id === key}
                          disabled={!allowed}
                          title={allowed ? k.name : `${k.name} — niedostępna w tym ćwiczeniu`}
                          onClick={() => choiceStore.set({ key: k.id })}
                        >
                          {k.name.split('-')[0]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Group>
        </div>
        <aside className="panel ds-side">
          <div className="ds-side-head">
            <span className="ds-ico" aria-hidden="true">
              <Icon name="hand" />
            </span>
            <div className="ds-side-title">
              <h2>{active.title}</h2>
              <span className="label">{keyDef.name}</span>
            </div>
          </div>
          <div className="ds-desc" ref={descRef}>
            <p style={{ WebkitLineClamp: descLines }}>{active.desc(keyDef)}</p>
          </div>
          <p className="ds-tip">
            <Icon name="bulb" />
            <span className="clamp-2">{active.tips[0]}</span>
          </p>
          <Seg
            value={hands}
            onChange={(v) => choiceStore.set({ hands: v })}
            label="Ręce"
            full
            options={HAND_OPTIONS.map((o) => ({ ...o, disabled: !active.hands.includes(o.v) }))}
          />
          <div className="ds-stats">
            <span className="label">Rekord</span>
            <span className="lcd ds-lcd">{best ? `${Math.round(best.best * 100)}%` : '—'}</span>
            {best && <Stars n={best.stars} />}
            <span className="ds-count num faint">
              {done}/{possible}
            </span>
          </div>
          <button className="btn primary big ds-start" onClick={() => go(`/cwiczenie/${id}`)}>
            <Icon name="play" /> Graj
          </button>
        </aside>
      </div>
    </div>
  );
}
