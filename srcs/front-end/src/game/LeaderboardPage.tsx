import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
 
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
  const cellClassName = 'border border-[#53627d] p-4 text-left';
 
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
    <section
      className="mx-auto mb-16 flex w-[calc(100%-2rem)] max-w-[760px] flex-col gap-6 text-white font-['Press_Start_2P',_monospace]"
      aria-labelledby="leaderboard-title"
    >
      <h2 id="leaderboard-title" className="m-0 text-center text-[1.5rem] tracking-[0] uppercase text-white">
        Leaderboard
      </h2>
      {isLoading && <p role="status">Loading leaderboard...</p>}
      {error && <p role="alert">{error}</p>}
      {!isLoading && !error && players.length === 0 && <p>No players to rank yet.</p>}
      {!isLoading && !error && players.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse bg-[#29344e]">
            <thead className="bg-[#1f3b4d] text-white">
              <tr>
                <th className={cellClassName} scope="col">Rank</th>
                <th className={cellClassName} scope="col">Player</th>
                <th className={cellClassName} scope="col">Wins</th>
              </tr>
            </thead>
            <tbody>
              {players.map((player, index) => (
                <tr key={player.id} className="first:text-[#ffb940]">
                  <td className={cellClassName}>{index + 1}</td>
                  <td className={cellClassName}>{player.username}</td>
                  <td className={cellClassName}>{player.wins}</td>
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
 