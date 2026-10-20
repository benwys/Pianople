import { useEffect, useRef, useState } from 'react';
import { GLOSSARY, GLOSSARY_CATEGORIES, type GlossaryCategory } from '../../data/glossary';
import { goUp } from '../../router';
import { chunk, Pager, PagerNav, Tabs, TopBar, useFitGrid } from '../kit';
import './drills.css';

const LAPTOP = '(min-width: 1100px) and (min-height: 680px)';

function useLaptop(): boolean {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(LAPTOP).matches);
  useEffect(() => {
    const mq = window.matchMedia(LAPTOP);
    const change = () => setOn(mq.matches);
    mq.addEventListener('change', change);
    return () => mq.removeEventListener('change', change);
  }, []);
  return on;
}

/** Słowniczek pojęć z lekcji: karty stronicowane bez przewijania, pogrupowane jak w kursie. */
export function GlossaryScreen() {
  const [cat, setCat] = useState<GlossaryCategory>('zapis');
  const [page, setPage] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const laptop = useLaptop();
  const fit = useFitGrid(ref, laptop ? { minW: 19, minH: 8.5, gap: 0.7 } : { minW: 15, minH: 6.6, gap: 0.6 });
  const terms = GLOSSARY.filter((t) => t.category === cat);
  const pages = chunk(terms, fit.per);
  const current = Math.min(page, pages.length - 1);

  return (
    <div className="screen drill-screen">
      <TopBar title="Słowniczek" sub={`${GLOSSARY.length} pojęć z lekcji — krótko i po polsku`} onBack={() => goUp('/trening')} />
      <Tabs
        label="Kategoria"
        value={cat}
        onChange={(v) => {
          setCat(v);
          setPage(0);
        }}
        tabs={GLOSSARY_CATEGORIES.map((c) => ({ v: c.id, label: c.label }))}
      />
      <div className="panel tab-panel gl-wrap">
        <div className="gl-grid" ref={ref}>
          <Pager count={pages.length} page={current} onPage={setPage} label="Pojęcia">
            {(i) => (
              <div className="gl-cards" style={{ gridTemplateColumns: `repeat(${fit.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${fit.rows}, minmax(0, 1fr))` }}>
                {pages[i].map((t, k) => (
                  <article key={t.term} className="gl-card enter" style={{ ['--i' as string]: k }}>
                    <h3>{t.term}</h3>
                    <p className="clamp-4">{t.text}</p>
                    {t.stage && <span className="gl-stage label">etap {t.stage}</span>}
                  </article>
                ))}
              </div>
            )}
          </Pager>
        </div>
        <PagerNav count={pages.length} page={current} onPage={setPage} />
      </div>
    </div>
  );
}
