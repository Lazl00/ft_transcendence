import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
import type { PlayerSession } from './PlayerSession';
 
interface StatsPageProps {
  player: PlayerSession;
}
 
interface PlayerMatch {
  match_id: number;
  is_winner: boolean;
  gamemode: 'CLASSIC' | 'ONLINE';
  status: 'STARTED' | 'FINISHED' | 'ABANDONED' | 'CANCELED';
  started_at: string;
  finished_at: string | null;
  time_taken: string | null;
  opponents: {
    id: number;
    username: string;
  }[];
}
 
// Match fields use the database/API enum values; unfinished matches have no finish time yet.
function isPlayerMatchList(value: unknown): value is PlayerMatch[] {
  return Array.isArray(value) && value.every((match) =>
    typeof match === 'object'
    && match !== null
    && 'match_id' in match
    && typeof match.match_id === 'number'
    && 'is_winner' in match
    && typeof match.is_winner === 'boolean'
    && 'gamemode' in match
    && (match.gamemode === 'CLASSIC' || match.gamemode === 'ONLINE')
    && 'status' in match
    && (match.status === 'STARTED' || match.status === 'FINISHED'
      || match.status === 'ABANDONED' || match.status === 'CANCELED')
    && 'started_at' in match
    && typeof match.started_at === 'string'
    && 'finished_at' in match
    && (typeof match.finished_at === 'string' || match.finished_at === null)
    && 'opponents' in match
    && Array.isArray(match.opponents)
    && match.opponents.every((opponent: unknown) =>
      typeof opponent === 'object'
      && opponent !== null
      && 'id' in opponent
      && typeof opponent.id === 'number'
      && 'username' in opponent
      && typeof opponent.username === 'string')
  );
}
 
function formatMatchDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString();
}
 
function formatDuration(value: string | null): string {
  if (!value) return '—';
  return `${value} sec`;
}
 
function StatsPage({ player }: StatsPageProps) {
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
 
  useEffect(() => {
    const controller = new AbortController();
 
    async function loadMatches() {
      try {
        // Request history for the selected player rather than looking up a global first player.
        const matchesResponse = await apiFetch(`/api/players/${player.id}/matches`, {
          signal: controller.signal,
        });
        if (!matchesResponse.ok) {
          throw new Error(`Could not load match history (HTTP ${matchesResponse.status}).`);
        }
 
        const matchesResult: unknown = await matchesResponse.json();
        if (!isPlayerMatchList(matchesResult)) {
          throw new Error('The server returned match history in an unexpected format.');
        }
 
        matchesResult.forEach((match) => {
          if (match.finished_at && match.started_at) {
            const finishedAt = new Date(match.finished_at).getTime();
            const startedAt = new Date(match.started_at).getTime();
            match.time_taken = String(((finishedAt - startedAt) / 1000).toFixed(3));
          } else {
            match.time_taken = null;
          }
        });
 
        setMatches(matchesResult);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : 'Could not load match history.');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }
 
    void loadMatches();
    return () => controller.abort();
  }, [player.id]);
 
  const cellClassName = 'border border-[#dddddd] p-2 text-left';
 
  return (
    <div className="text-white">
      {isLoading && <p role="status">Loading stats...</p>}
      {error && <p role="alert">{error}</p>}
      {!isLoading && !error && matches.length === 0 && (
        <p>{player.username} has no match history yet.</p>
      )}
      {!isLoading && !error && matches.length > 0 && (
        <>
          <h2 className="m-0 text-center text-[1.5rem] tracking-[0] uppercase text-white">
            {player.username}'s match history
          </h2>
          <table className="w-full border-collapse">
            <thead className="bg-[#1f3b4d] text-white">
              <tr>
                <th className={cellClassName}>Date</th>
                <th className={cellClassName}>Game mode</th>
                <th className={cellClassName}>Time</th>
                <th className={cellClassName}>Result</th>
                <th className={cellClassName}>Opponent(s)</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((match) => (
                <tr
                  key={match.match_id}
                  className={match.status === 'FINISHED' && match.is_winner ? 'bg-[#34557a]' : 'bg-[#29344e]'}
                >
                  <td className={cellClassName}>{formatMatchDate(match.started_at)}</td>
                  <td className={cellClassName}>{match.gamemode}</td>
                  <td className={cellClassName}>{formatDuration(match.time_taken)}</td>
                  <td className={cellClassName}>
                    {match.status !== 'FINISHED' && match.status !== 'ABANDONED' && match.status !== 'CANCELED'
                      ? 'No result'
                      : match.is_winner ? 'Won' : 'Lost'}
                  </td>
                  <td className={cellClassName}>
                    {match.opponents.length > 0 ? (
                      <ul>
                        {match.opponents.map((opponent) => (
                          <li className="ml-[10px]" key={opponent.id}>{opponent.username}</li>
                        ))}
                      </ul>
                    ) : (
                      'No opponents'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
 
export default StatsPage;
 