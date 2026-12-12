import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

type Board = 'wins' | 'winrate' | 'level';

type Row = {
    rank: number;
    id: number;
    username: string;
    level: number;
    xp: number;
    wins: number;
    losses: number;
    winrate: number;    // 0..1
    avatar_path: string;
};

const LABELS: Record<Board, string> = { wins: 'Most wins', winrate: 'Best winrate (5+ games)', level: 'Highest level' };

// `refreshKey`: change it (e.g. after onResultSaved) to reload the ranking
export default function Leaderboard({ refreshKey = 0, highlightId }: { refreshKey?: number; highlightId?: number }) {
    const [board, setBoard] = useState<Board>('wins');
    const [rows, setRows] = useState<Row[]>([]);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        apiFetch(`/api/leaderboard?by=${board}&limit=20`)
            .then(async (response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const data: unknown = await response.json();
                if (!Array.isArray(data)) throw new Error('Unexpected response');
                if (!cancelled) { setRows(data as Row[]); setError(null); }
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load the leaderboard');
            });
        return () => { cancelled = true; };
    }, [board, refreshKey]);

    return (
        <section className="leaderboard">
            <select value={board} onChange={(e) => setBoard(e.target.value as Board)}>
                {(Object.keys(LABELS) as Board[]).map((b) => <option key={b} value={b}>{LABELS[b]}</option>)}
            </select>
            {error && <p className="error">{error}</p>}
            <ol>
                {rows.map((row) => (
                    <li key={row.id} style={row.id === highlightId ? { fontWeight: 'bold' } : undefined}>
                        #{row.rank} {row.username} — lvl {row.level} · {row.wins}W/{row.losses}L · {Math.round(row.winrate * 100)}%
                    </li>
                ))}
            </ol>
        </section>
    );
}
