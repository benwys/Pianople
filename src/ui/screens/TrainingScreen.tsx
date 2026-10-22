import { earTrainingStore } from '../../games/earTrainingStore';
import { noteQuizStore } from '../../games/noteQuizStore';
import { drillsStore } from '../../store/drills';
import { go } from '../../router';
import { useStore } from '../../store/store';
import { Icon, type IconName } from '../Icons';
import { TopBar } from '../kit';
import './training.css';

function Game({
  icon,
  tone,
  title,
  text,
  record,
  path,
  tags,
  i,
}: {
  icon: IconName;
  tone: 'sea' | 'leaf' | 'pine' | 'peach';
  title: string;
  text: string;
  record: string;
  path: string;
  tags: string[];
  i: number;
}) {
  return (
    <button className={`game enter ${tone}`} style={{ ['--i' as string]: i }} onClick={() => go(path)}>
      <span className="game-art" aria-hidden="true">
        <Icon name={icon} />
      </span>
      <span className="game-body">
        <span className="game-title">{title}</span>
        <span className="game-text">{text}</span>
        <span className="game-tags" data-fit="clip">
          {tags.map((t) => (
            <span key={t} className="tag">
              {t}
            </span>
          ))}
        </span>
      </span>
      <span className="game-foot">
        <span className="game-record num">{record}</span>
        <span className="btn primary game-play">
          <Icon name="play" /> Graj
        </span>
      </span>
    </button>
  );
}

export function TrainingScreen() {
  const quiz = useStore(noteQuizStore);
  const ear = useStore(earTrainingStore);
  const quizBest = Math.max(0, ...Object.values(quiz.best).map((b) => b.score));
  const earBest = Math.max(0, ...Object.values(ear.best));
  const drills = useStore(drillsStore);
  const techDone = Object.values(drills.tech).filter((d) => d.stars > 0).length;
  const sightPlays = Object.values(drills.levels).reduce((n, l) => n + l.plays, 0);
  return (
    <div className="screen training-screen">
      <TopBar title="Trening" sub="Krótkie gry, które uzupełniają lekcje">
        <button className="btn sm" onClick={() => go('/trening/slowniczek')}>
          <Icon name="book" /> Słowniczek
        </button>
      </TopBar>
      <div className="games">
        <Game
          i={0}
          icon="staff"
          tone="sea"
          title="Czytanie nut"
          text="Na pięciolinii pojawia się nuta — zagraj ją na pianinie albo wybierz jej nazwę. Klucz wiolinowy i basowy, coraz szerszy zakres."
          tags={['2 klucze', '5 poziomów', 'na czas']}
          record={quizBest > 0 ? `Rekord: ${quizBest} pkt` : 'Bez rekordu'}
          path="/trening/nuty"
        />
        <Game
          i={1}
          icon="listen"
          tone="leaf"
          title="Trening słuchu"
          text="Posłuchaj dźwięku, interwału, akordu albo krótkiej melodii i odtwórz je na klawiaturze."
          tags={['dźwięki', 'interwały', 'melodie']}
          record={earBest > 0 ? `Najlepiej: ${earBest}%` : 'Bez rekordu'}
          path="/trening/sluch"
        />
        <Game
          i={2}
          icon="hand"
          tone="pine"
          title="Technika"
          text="Pozycje pięciopalcowe, gamy ze standardowym palcowaniem, przewroty, pasaże, kadencje i Hanon — łącznie 14 tonacji."
          tags={['14 tonacji', 'gamy', 'pasaże']}
          record={techDone > 0 ? `Zaliczone: ${techDone}` : 'Bez wyników'}
          path="/trening/technika"
        />
        <Game
          i={3}
          icon="eye"
          tone="peach"
          title="A vista"
          text="Za każdym razem nowa melodia albo rytm, dopasowane do etapu kursu. Czytasz z nut i grasz bez zatrzymywania."
          tags={['5 poziomów', 'rytm', 'nowe nuty']}
          record={sightPlays > 0 ? `Zagrane: ${sightPlays}` : 'Bez wyników'}
          path="/trening/a-vista"
        />
      </div>
    </div>
  );
}
