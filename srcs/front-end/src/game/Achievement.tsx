import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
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
  const containerClassName = 'flex flex-col items-center p-5 text-white';

  if (isLoading) {
    return <div className={containerClassName}>Loading achievements...</div>;
  }

  if (loadError?.playerId === player.id) {
    return <div className={containerClassName}>Error: {loadError.message}</div>;
  }

  const achievements = loaded?.playerId === player.id ? loaded.achievements : [];
  const unlockedAchievementIds = loaded?.playerId === player.id ? loaded.unlockedAchievementIds : new Set<number>();

  const baseCardClassName = 'flex min-w-0 flex-col gap-3 rounded-lg border p-4 bg-[#1D5F63]';
  const lockedCardClassName = 'border-[#53627d] text-white';
  const unlockedCardClassName = 'border-[#4AA864] text-[#4AA864]';

  return (
    <div className={containerClassName}>
      <h1 className="mb-5 text-[2em] font-bold">Achievements</h1>
      <ul className="mx-0 grid w-[min(100%,900px)] list-none grid-cols-2 gap-4 p-0 max-[560px]:grid-cols-1">
        {achievements.map((achievement) => {
          const isUnlocked = unlockedAchievementIds.has(achievement.id);
          return (
            <li
              key={achievement.id}
              className={`${baseCardClassName} ${isUnlocked ? unlockedCardClassName : lockedCardClassName}`}
            >
              <strong className="[overflow-wrap:anywhere]">{achievement.name}</strong>
              <span>{achievement.unlock_condition}</span>
              {isUnlocked && <span className="font-bold">Unlocked</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default Achievements;