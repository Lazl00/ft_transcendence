import { useCallback, useEffect, useState } from 'react';
import Game from './Game';
import OnlineClient from './online/OnlineClient';
import type { OpponentInfo } from './online/protocol';

type Phase = 'idle' | 'searching' | 'racing' | 'over';

interface OnlineLobbyProps {
    playerId: number;
    onResultSaved: () => void;
    onExit: () => void;
}

// Two players found each other: the server waits a few seconds for a possible 3rd player
type Pending = { opponents: OpponentInfo[]; deadline: number };

// Matchmaking screen: find opponents, then race. The WebSocket lives here for the whole visit,
// so "Play again" reuses it. Leaving the page closes it: the server then handles the forfeit.
export default function OnlineLobby({ playerId, onResultSaved, onExit }: OnlineLobbyProps) {
    const [net] = useState(() => new OnlineClient());
    const [phase, setPhase] = useState<Phase>('idle');
    const [match, setMatch] = useState<{ id: number; seed: number; opponents: OpponentInfo[] } | null>(null);
    const [pending, setPending] = useState<Pending | null>(null);
    const [secondsLeft, setSecondsLeft] = useState(0);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const offMessage = net.onMessage((msg) => {
            switch (msg.type) {
                case 'queued':
                    setPending(null);   // back in the queue (the pending group dissolved)
                    break;
                case 'lobby':
                    setPending({ opponents: msg.opponents, deadline: performance.now() + msg.waitMs });
                    break;
                case 'match_found':
                    setPending(null);
                    setMatch({ id: msg.matchId, seed: msg.seed, opponents: msg.opponents });
                    setPhase('racing');
                    break;
                case 'end':
                    setPhase('over');
                    break;
                case 'error':
                    setError(msg.message);
                    setPending(null);
                    setPhase((p) => (p === 'searching' ? 'idle' : p));
                    break;
            }
        });
        const offClose = net.onClose(() => {
            setError('Connection to the game server lost.');
            setPending(null);
            setPhase((p) => (p === 'searching' ? 'idle' : p));   // during a race the scene shows it itself
        });

        return () => {
            offMessage();
            offClose();
            net.close();
        };
    }, [net]);

    // Countdown of the "waiting for a 3rd player" window
    useEffect(() => {
        if (!pending) {
            return;
        }
        const tick = () => setSecondsLeft(Math.max(0, Math.ceil((pending.deadline - performance.now()) / 1000)));
        tick();
        const id = window.setInterval(tick, 250);
        return () => window.clearInterval(id);
    }, [pending]);

    const search = useCallback(async () => {
        setError(null);
        setMatch(null);
        setPending(null);
        setPhase('searching');
        try {
            await net.connect();
            net.send({ type: 'queue' });
        } catch (err) {
            setPhase('idle');
            setError(err instanceof Error ? err.message : 'Could not reach the game server.');
        }
    }, [net]);

    const cancelSearch = () => {
        net.send({ type: 'leave_queue' });
        setPending(null);
        setPhase('idle');
    };

    const names = match?.opponents.map((o) => o.username).join(' and ') ?? '';

    return (
        <div className="online-lobby">
            {error && <p className="error" role="alert">{error}</p>}

            <div className="online-lobby-actions">
                {phase === 'idle' && (
                    <button className="mode-button" type="button" onClick={search}>
                        <i className="fa-solid fa-magnifying-glass"></i>
                        <span>Find an opponent</span>
                    </button>
                )}

                {phase === 'searching' && (
                    <>
                        {pending ? (
                            <>
                                <p>Opponent found: {pending.opponents.map((o) => o.username).join(', ')}</p>
                                <p>Waiting for a 3rd player... {secondsLeft}s</p>
                            </>
                        ) : (
                            <p>Searching for an opponent...</p>
                        )}
                        <button className="mode-button" type="button" onClick={cancelSearch}>
                            <i className="fa-solid fa-xmark"></i>
                            <span>Cancel</span>
                        </button>
                    </>
                )}
            </div>

            {(phase === 'racing' || phase === 'over') && match && (
                <>
                    <p>You vs {names}</p>
                    <Game
                        key={match.id}
                        playerId={playerId}
                        mode="online"
                        seed={match.seed}
                        net={net}
                        opponent={match.opponents[0]}
                        onResultSaved={onResultSaved}
                    />
                </>
            )}

            <div className="online-lobby-actions">
                {phase === 'over' && (
                    <button className="mode-button" type="button" onClick={search}>
                        <i className="fa-solid fa-rotate-right"></i>
                        <span>Play again</span>
                    </button>
                )}
                <button className="back-button" type="button" onClick={onExit}>
                    {phase === 'racing' ? 'Forfeit and leave' : 'Back'}
                </button>
            </div>
        </div>
    );
}
