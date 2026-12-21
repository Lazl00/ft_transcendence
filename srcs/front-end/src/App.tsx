import { useEffect, useState } from 'react';
// import './App.css';
import HomePage from './game/HomePage';
import LoginPage from './game/LoginPage';
import { isPlayerSession, type PlayerSession } from './game/PlayerSession';
import { AUTH_LOGOUT_EVENT } from './api';

// Ask the server who is logged in: the session lives in an httpOnly cookie
// that this code can't read, so the server is the only source of truth.
async function fetchCurrentPlayer(signal: AbortSignal): Promise<PlayerSession | null> {
    try {
        const response = await fetch('/api/auth/me', { signal });
        if (!response.ok) return null;
        const result: unknown = await response.json();
        return isPlayerSession(result) ? result : null;
    } catch {
        return null;
    }
}

function App() {
    const [player, setPlayer] = useState<PlayerSession | null>(null);
    const [isCheckingSession, setIsCheckingSession] = useState(true);

    // Restore the session after a reload.
    useEffect(() => {
        const controller = new AbortController();
        fetchCurrentPlayer(controller.signal).then((current) => {
            if (controller.signal.aborted) return;
            setPlayer(current);
            setIsCheckingSession(false);
        });
        return () => controller.abort();
    }, []);

    // Any API call answered with 401 (session expired or deleted) sends the player back to the login page.
    useEffect(() => {
        const handleExpiredSession = () => setPlayer(null);
        window.addEventListener(AUTH_LOGOUT_EVENT, handleExpiredSession);
        return () => window.removeEventListener(AUTH_LOGOUT_EVENT, handleExpiredSession);
    }, []);

    async function handleLogout() {
        // The session is deleted on the server; the page goes back to login even if the request fails.
        await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
        setPlayer(null);
    }

    if (isCheckingSession) {
        return <main className="inset-0 flex flex-col items-center justify-start gap-[1rem]" />;
    }

    return (
        <main className="inset-0 flex flex-col items-center justify-start gap-[1rem]">
            {/* Keep the game behind the login page until the server confirms a session. */}
            {player
                ? <HomePage
                    player={player}
                    onLogout={handleLogout}
                    onPlayerUpdate={(updatedPlayer) => setPlayer(updatedPlayer)}
                />
                : <LoginPage onLogin={setPlayer} />}
        </main>
    );
}

export default App;
