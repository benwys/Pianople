import { RELEASES, type ReleaseItem } from '../data/changelog';
import { go } from '../router';
import { settingsStore } from '../store/settings';
import { Icon } from './Icons';
import { Mascot, Sheet } from './kit';
import './whatsNew.css';

function Card({ item, index, onPick }: { item: ReleaseItem; index: number; onPick: (route: string) => void }) {
  const body = (
    <>
      <span className="wn-card-ico" aria-hidden="true">
        <Icon name={item.icon} />
      </span>
      <span className="wn-card-txt">
        <span className="wn-card-title">{item.title}</span>
        <span className="wn-card-text clamp-2">{item.text}</span>
      </span>
    </>
  );
  if (!item.route) {
    return (
      <div className="wn-card enter" style={{ ['--i' as string]: index }}>
        {body}
      </div>
    );
  }
  return (
    <button
      className="wn-card wn-card-link enter"
      style={{ ['--i' as string]: index }}
      onClick={() => onPick(item.route!)}
      aria-label={`${item.title} — ${item.text}`}
    >
      {body}
    </button>
  );
}

/** Okno „Co nowego”: Pino, wersja i kafle zmian. Zamknięcie zapisuje wersję jako widzianą. */
export function WhatsNew({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  const release = RELEASES[0];
  const close = () => {
    settingsStore.set({ seenVersion: __APP_VERSION__ });
    onClose();
  };
  const openRoute = (route: string) => {
    go(route);
    close();
  };
  return (
    <Sheet title="Co nowego" onClose={close} fixed className="wn-sheet" closeLabel="Zamknij">
      <div className="wn-body">
        <div className="wn-side">
          <div className="wn-pino">
            <Mascot mood="wave" className="wn-mascot" />
          </div>
          <span className="lcd wn-version">Wersja {release.version}</span>
        </div>
        <div className="wn-grid" aria-label="Zmiany w tej wersji">
          {release.items.map((item, i) => (
            <Card key={item.title} item={item} index={i} onPick={openRoute} />
          ))}
        </div>
      </div>
      <div className="wn-foot">
        <button className="btn primary big" onClick={close}>
          Gramy!
        </button>
      </div>
    </Sheet>
  );
}
