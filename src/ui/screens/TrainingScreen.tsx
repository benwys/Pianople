import { go, goUp } from '../../router';
import { Icon } from '../Icons';

export function TrainingScreen() {
  return (
    <div className="screen">
      <div className="topbar">
        <button className="icon-btn" onClick={() => goUp('/')} aria-label="Wróć">
          <Icon name="back" />
        </button>
        <div className="titles">
          <h1>Trening</h1>
          <div className="sub">Krótkie gry, które uzupełniają lekcje</div>
        </div>
      </div>
      <div className="actions training">
        <button className="action" onClick={() => go('/trening/nuty')}>
          <span className="ico" style={{ background: 'var(--rh)' }}>
            <Icon name="notes" />
          </span>
          <span className="txt">
            <h3>Czytanie nut</h3>
            <p>Na pięciolinii pojawia się nuta — zagraj ją na pianinie. Klucz wiolinowy i basowy, coraz szerszy zakres.</p>
          </span>
        </button>
        <button className="action" onClick={() => go('/trening/sluch')}>
          <span className="ico" style={{ background: 'var(--teal)' }}>
            <Icon name="listen" />
          </span>
          <span className="txt">
            <h3>Trening słuchu</h3>
            <p>Posłuchaj dźwięku, interwału albo krótkiej melodii i odtwórz ją na klawiaturze.</p>
          </span>
        </button>
      </div>
    </div>
  );
}
