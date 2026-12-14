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

// Matchmaking screen: find an opponent, then race. The WebSocket lives here for the whole visit,
// so "Play again" reuses it. Leaving the page closes it: the server then handles the forfeit.
export default function OnlineLobby({ playerId, onResultSaved, onExit }: OnlineLobbyProps) {
    const [net] = useState(() => new OnlineClient());
    const [phase, setPhase] = useState<Phase>('idle');
    const [match, setMatch] = useState<{ id: number; seed: number; opponent: OpponentInfo } | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const offMessage = net.onMessage((msg) => {
            switch (msg.type) {
                case 'match_found':
                    setMatch({ id: msg.matchId, seed: msg.seed, opponent: msg.opponent });
                    setPhase('racing');
                    break;
                case 'end':
                    setPhase('over');
                    break;
                case 'error':
                    setError(msg.message);
                    setPhase((p) => (p === 'searching' ? 'idle' : p));
                    break;
            }
        });
        const offClose = net.onClose(() => {
            setError('Connection to the game server lost.');
            setPhase((p) => (p === 'searching' ? 'idle' : p));   // during a race the scene shows it itself
        });

        return () => {
            offMessage();
            offClose();
            net.close();
        };
    }, [net]);

    const search = useCallback(async () => {
        setError(null);
        setMatch(null);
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
        setPhase('idle');
    };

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
                        <p>Searching for an opponent...</p>
                        <button className="mode-button" type="button" onClick={cancelSearch}>
                            <i className="fa-solid fa-xmark"></i>
                            <span>Cancel</span>
                        </button>
                    </>
                )}
            </div>

            {(phase === 'racing' || phase === 'over') && match && (
                <>
                    <p>You vs {match.opponent.username}</p>
                    <Game
                        key={match.id}
                        playerId={playerId}
                        mode="online"
                        seed={match.seed}
                        net={net}
                        opponent={match.opponent}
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
