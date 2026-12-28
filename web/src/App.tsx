import { useCallback, useEffect, useState } from 'react';
import HomePage from './pages/HomePage';
import LobbyPage from './pages/LobbyPage';

function parseLobbyCode(hash: string): string | null {
  const match = hash.match(/^#\/lobby\/([a-zA-Z]{4})\/?$/);
  return match ? match[1].toUpperCase() : null;
}

export default function App() {
  const [lobbyCode, setLobbyCode] = useState<string | null>(() =>
    parseLobbyCode(window.location.hash),
  );

  useEffect(() => {
    const onHashChange = () => {
      setLobbyCode(parseLobbyCode(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateLobby = useCallback((code: string) => {
    window.location.hash = '#/lobby/' + code.toUpperCase();
  }, []);

  const navigateHome = useCallback(() => {
    window.location.hash = '#/';
  }, []);

  if (lobbyCode) {
    return <LobbyPage code={lobbyCode} onLeave={navigateHome} />;
  }

  return <HomePage onNavigateLobby={navigateLobby} />;
}
