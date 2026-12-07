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
  acquired_at?: string;
}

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
    && (!('acquired_at' in item) || typeof item.acquired_at === 'string')
  );
}

interface ProfilePageProps {
  player: PlayerSession;
}

function Achievements({player}: ProfilePageProps) {
  const [loaded, setLoaded] = useState<{
    playerId: number;
    achievements: Achievement[];
    unlockedAchievementIds: Set<number>;
  } | null>(null);
  const [loadError, setLoadError] = useState<{ playerId: number; message: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadAchievements() {
      try {
        const [allResponse, unlockedResponse] = await Promise.all([
          apiFetch('/api/achievements', { signal: controller.signal }),
          apiFetch(`/api/players/${player.id}/achievements`, { signal: controller.signal }),
        ]);

        if (!allResponse.ok) {
          throw new Error(`Could not load achievements (HTTP ${allResponse.status}).`);
        }
        if (!unlockedResponse.ok) {
          throw new Error(`Could not load unlocked achievements (HTTP ${unlockedResponse.status}).`);
        }

        const [allResult, unlockedResult]: [unknown, unknown] = await Promise.all([
          allResponse.json(),
          unlockedResponse.json(),
        ]);
        if (!isAchievementList(allResult) || !isAchievementList(unlockedResult)) {
          throw new Error('The server returned achievements in an unexpected format.');
        }

        setLoaded({
          playerId: player.id,
          achievements: allResult,
          unlockedAchievementIds: new Set(unlockedResult.map((achievement) => achievement.id)),
        });
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setLoadError({
          playerId: player.id,
          message: loadError instanceof Error ? loadError.message : 'Could not load achievements.',
        });
      }
    }

    void loadAchievements();
    return () => controller.abort();
  }, [player.id]);

  const isLoading = loaded?.playerId !== player.id && loadError?.playerId !== player.id;

  if (isLoading) {
    return <div className="achievements-container">Loading achievements...</div>;
  }

  if (loadError?.playerId === player.id) {
    return <div className="achievements-container">Error: {loadError.message}</div>;
  }

  const achievements = loaded?.playerId === player.id ? loaded.achievements : [];
  const unlockedAchievementIds = loaded?.playerId === player.id ? loaded.unlockedAchievementIds : new Set<number>();

  return (
    <div className="achievements-container">
      <h1>Achievements</h1>
      <ul className="achievements-list">
        {achievements.map((achievement) => {
          const isUnlocked = unlockedAchievementIds.has(achievement.id);
          return (
            <li
              key={achievement.id}
              className={`achievement-card${isUnlocked ? ' achievement-unlocked' : ''}`}
            >
              <strong className="achievement-card__name">{achievement.name}</strong>
              <span>{achievement.unlock_condition}</span>
              {isUnlocked && <span className="achievement-card__status">Unlocked</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default Achievements;