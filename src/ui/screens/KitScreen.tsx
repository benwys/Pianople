import { useRef, useState } from 'react';
import { goUp } from '../../router';
import { Icon, LevelBars, Stars } from '../Icons';
import { chunk, Group, Knob, Mascot, Pager, PagerNav, Seg, Sheet, Stepper, Switch, Tabs, Toggle, TopBar, useFitGrid } from '../kit';
import { MicChip } from '../MicChip';
import { LEVEL_COLORS } from '../theme';
import { toast } from '../toast';

/** Galeria komponentów (tylko w trybie deweloperskim: #/dev/kit). */
export function KitScreen() {
  const [seg, setSeg] = useState<'wait' | 'tempo'>('wait');
  const [hands, setHands] = useState<'R' | 'L' | 'both'>('both');
  const [tempo, setTempo] = useState(100);
  const [loop, setLoop] = useState(true);
  const [sw, setSw] = useState(false);
  const [knob, setKnob] = useState(0.5);
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a');
  const [page, setPage] = useState(0);
  const [sheet, setSheet] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const fit = useFitGrid(gridRef, { minW: 7, minH: 3.2, gap: 0.5 });
  const items = Array.from({ length: 23 }, (_, i) => i + 1);
  const pages = chunk(items, fit.per);
  return (
    <div className="screen">
      <TopBar title="Kit" sub="Komponenty systemu „papier i tusz”" onBack={() => goUp('/')}>
        <MicChip />
      </TopBar>
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', alignItems: 'flex-start' }}>
          <div className="row">
            <button className="btn primary">
              <Icon name="play" /> Start
            </button>
            <button className="btn">Posłuchaj</button>
            <button className="btn ghost">Pokaz</button>
          </div>
          <div className="row">
            <button className="icon-btn">
              <Icon name="pause" />
            </button>
            <button className="icon-btn on">
              <Icon name="metronome" />
            </button>
            <button className="btn dark sm">Ciemny</button>
            <button className="btn sm" disabled>
              Wyłączony
            </button>
          </div>
          <Seg value={seg} onChange={setSeg} options={[{ v: 'wait', label: 'Czekaj na mnie' }, { v: 'tempo', label: 'W tempie' }]} />
          <Seg size="sm" value={hands} onChange={setHands} options={[{ v: 'R', label: 'Prawa' }, { v: 'L', label: 'Lewa' }, { v: 'both', label: 'Obie' }]} />
          <Stepper label="Tempo" value={tempo} min={40} max={120} step={5} onChange={setTempo} format={(v) => `${v}%`} />
          <div className="row">
            <Toggle on={loop} onChange={setLoop} label="Pętla" />
            <Switch on={sw} onChange={setSw} label="Przełącznik" />
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <Group label="Pokrętła">
            <div className="row" style={{ justifyContent: 'space-around' }}>
              <Knob label="Czułość" value={knob} min={0} max={1} step={0.05} onChange={setKnob} />
              <Knob label="Głośność" value={1 - knob} min={0} max={1} step={0.05} onChange={(v) => setKnob(1 - v)} />
            </div>
          </Group>
          <div className="row">
            <Stars n={2} />
            <LevelBars level={3} color={LEVEL_COLORS[3]} />
            <span className="tag pine">pine</span>
            <span className="tag leaf">leaf</span>
            <span className="badge">badge</span>
            <span className="led on" />
            <span className="led rec" />
          </div>
          <div className="row">
            <span className="lcd big">120</span>
            <button className="btn" onClick={() => toast('Nowa odznaka: Pierwsza gwiazdka', 3000, 'happy')}>
              Toast
            </button>
            <button className="btn" onClick={() => setSheet(true)}>
              Okno
            </button>
          </div>
          <div className="row">
            {(['idle', 'happy', 'sad', 'wow', 'sleep', 'listen', 'wave'] as const).map((m) => (
              <Mascot key={m} mood={m} className="kit-m" />
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <Tabs value={tab} onChange={setTab} tabs={[{ v: 'a', label: 'Strony', icon: 'library' }, { v: 'b', label: 'Druga' }, { v: 'c', label: 'Trzecia' }]} />
          <div className="panel tab-panel" style={{ gap: '0.5rem' }}>
            <div ref={gridRef} style={{ flex: 1, minHeight: 0, display: 'flex' }}>
              <Pager count={pages.length} page={page} onPage={setPage}>
                {(i) => (
                  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${fit.cols}, 1fr)`, gridTemplateRows: `repeat(${fit.rows}, 1fr)`, gap: '0.5rem', height: '100%' }}>
                    {pages[i].map((n, k) => (
                      <button key={n} className="card enter" style={{ ['--i' as string]: k, padding: '0.4rem' }}>
                        <b className="px">#{n}</b>
                      </button>
                    ))}
                  </div>
                )}
              </Pager>
            </div>
            <PagerNav count={pages.length} page={page} onPage={setPage} />
          </div>
        </div>
      </div>
      {sheet && (
        <Sheet title="Okno" onClose={() => setSheet(false)}>
          <p>Treść okna dialogowego. Esc zamyka.</p>
          <div className="row">
            <button className="btn primary" onClick={() => setSheet(false)}>
              OK
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
