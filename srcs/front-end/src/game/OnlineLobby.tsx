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
    const modeButtonClassName = '[font-family:inherit] flex min-w-40 flex-col items-center justify-center gap-4 rounded-xl border-0 bg-[#319490] px-8 py-6 text-base font-bold text-white cursor-pointer [transition:background-color_0.2s,transform_0.1s] hover:bg-[#3D804D] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2';
    const backButtonClassName = '[font-family:inherit] mt-4 mb-8 h-auto w-auto rounded-xl border-0 bg-[#319490] px-8 py-4 text-base font-bold text-white cursor-pointer [transition:background-color_0.2s,transform_0.1s] hover:bg-[#3D804D] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2';

    return (
        <div className="flex flex-col items-center gap-4 p-4 text-center text-white [&_p]:m-0 [&_p]:text-base">
            {error && <p className="text-[#ff6b6b]" role="alert">{error}</p>}

            <div className="flex flex-wrap items-center justify-center gap-4">
                {phase === 'idle' && (
                    <button className={modeButtonClassName} type="button" onClick={search}>
                        <i className="fa-solid fa-magnifying-glass text-5xl"></i>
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
                        <button className={modeButtonClassName} type="button" onClick={cancelSearch}>
                            <i className="fa-solid fa-xmark text-5xl"></i>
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

            <div className="flex flex-wrap items-center justify-center gap-4">
                {phase === 'over' && (
                    <button className={modeButtonClassName} type="button" onClick={search}>
                        <i className="fa-solid fa-rotate-right text-5xl"></i>
                        <span>Play again</span>
                    </button>
                )}
                <button className={backButtonClassName} type="button" onClick={onExit}>
                    {phase === 'racing' ? 'Forfeit and leave' : 'Back'}
                </button>
            </div>
        </div>
    );
}
