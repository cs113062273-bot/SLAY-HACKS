import { useSession } from './engine/session';
import { Landing } from './ui/Landing';
import { Report } from './ui/Report';

export default function App() {
  const phase = useSession((s) => s.phase);
  if (phase === 'checking' || phase === 'done') return <Report />;
  return <Landing />;
}
