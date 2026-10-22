import { useHomeData } from './home/data';
import { HomeHeader } from './home/parts';
import { TapeHome } from './home/TapeHome';
import './home/shared.css';

export function Home() {
  const d = useHomeData();
  return (
    <div className="screen home-screen">
      <HomeHeader d={d} />
      <TapeHome d={d} />
    </div>
  );
}
