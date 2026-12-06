import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
import './Achievements.css';
import type { PlayerSession } from './PlayerSession';


interface Achievement {
  id: number;
  name: string;
  unlock_condition: string;
  stat: string;
    threshold: number;
    acquired_at?: string; // Optional property to indicate when the achievement was unlocked
}

// TODO: fetch acievements unlocked by player and modify the display for those achievements.

function isAchievementList(value: unknown): value is Achievement[] {
  return Array.isArray(value) && value.every((item) =>
    typeof item === 'object'
    && item !== null
    && 'id' in item
    && typeof item.id === 'number'
    && 'name' in item
    && typeof item.name === 'string'
    && 'unlock_condition' in item
    && typeof item.unlock_condition === 'string'
    && 'stat' in item
    && typeof item.stat === 'string'
    && 'threshold' in item
    && typeof item.threshold === 'number'
    && 'acquired_at' in item
    && (typeof item.acquired_at === 'string' || item.acquired_at === undefined) 
  );
}

interface ProfilePageProps {
  player: PlayerSession;
}

function Achievements({player}: ProfilePageProps) {
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadAchievements() {
      try {
        const response = await apiFetch(`/api/players/${player.id}/achievements`, { signal: controller.signal });

        if (!response.ok) {
          throw new Error(`Could not load achievements (HTTP ${response.status}).`);
        }

        const result: unknown = await response.json();
        if (!isAchievementList(result)) {
          throw new Error('The server returned achievements in an unexpected format.');
        }

        setAchievements(result);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : 'Could not load achievements.');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadAchievements();
    return () => controller.abort();
  }, []);

  if (isLoading) {
    return <div className="achievements-container">Loading achievements...</div>;
  }

  if (error) {
    return <div className="achievements-container">Error: {error}</div>;
  }

  return (
    <div className="achievements-container">
      <h1>Achievements</h1>
      <ul>
        {achievements.map((achievement) => (
          <li
            key={achievement.id}
            className={achievement.id % 3 === 0 ? 'achievement-multiple-of-three' : undefined}
          >
            <strong>{achievement.name}</strong>: {achievement.unlock_condition}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default Achievements;