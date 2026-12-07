import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
import './LeaderboardPage.css';

interface LeaderboardPlayer {
  id: number;
  username: string;
  wins: number;
}

function isLeaderboardPlayerList(value: unknown): value is LeaderboardPlayer[] {
  return Array.isArray(value) && value.every((player) =>
    typeof player === 'object'
    && player !== null
    && 'id' in player
    && typeof player.id === 'number'
    && 'username' in player
    && typeof player.username === 'string'
    && 'wins' in player
    && typeof player.wins === 'number'
    && Number.isInteger(player.wins)
    && player.wins >= 0
  );
}

function LeaderboardPage() {
  const [players, setPlayers] = useState<LeaderboardPlayer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadLeaderboard() {
      try {
        const response = await apiFetch('/api/players', { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`Could not load leaderboard (HTTP ${response.status}).`);
        }

        const result: unknown = await response.json();
        if (!isLeaderboardPlayerList(result)) {
          throw new Error('The server returned leaderboard data in an unexpected format.');
        }

        const topPlayers = [...result]
          .sort((a, b) => b.wins - a.wins || a.username.localeCompare(b.username))
          .slice(0, 5);
        setPlayers(topPlayers);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : 'Could not load leaderboard.');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadLeaderboard();
    return () => controller.abort();
  }, []);

  return (
    <section className="leaderboard-page" aria-labelledby="leaderboard-title">
      <h2 id="leaderboard-title">Leaderboard</h2>
      {isLoading && <p role="status">Loading leaderboard...</p>}
      {error && <p role="alert">{error}</p>}
      {!isLoading && !error && players.length === 0 && <p>No players to rank yet.</p>}
      {!isLoading && !error && players.length > 0 && (
        <div className="leaderboard-table-wrapper">
          <table className="leaderboard-table">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Player</th>
                <th scope="col">Wins</th>
              </tr>
            </thead>
            <tbody>
              {players.map((player, index) => (
                <tr key={player.id}>
                  <td>{index + 1}</td>
                  <td>{player.username}</td>
                  <td>{player.wins}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default LeaderboardPage;
