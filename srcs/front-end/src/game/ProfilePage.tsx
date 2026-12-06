import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
import type { PlayerSession } from './PlayerSession';

interface PlayerProfile {
  id: number;
  username: string;
  level: number;
  xp: number;
  money: number;
}

function isPlayerProfile(value: unknown): value is PlayerProfile {
  return typeof value === 'object'
    && value !== null
    && 'id' in value
    && typeof value.id === 'number'
    && 'username' in value
    && typeof value.username === 'string'
    && 'level' in value
    && typeof value.level === 'number'
    && 'xp' in value
    && typeof value.xp === 'number'
    && 'money' in value
    && typeof value.money === 'number';
}

interface ProfilePageProps {
  player: PlayerSession;
}

function ProfilePage({ player }: ProfilePageProps) {
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadProfile() {
      try {
        const response = await apiFetch(`/api/players/${player.id}`, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`Could not load player profile (HTTP ${response.status}).`);
        }

        const result: unknown = await response.json();
        if (!isPlayerProfile(result) || result.id !== player.id) {
          throw new Error('The server returned an unexpected player profile.');
        }

        setProfile(result);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : 'Could not load player profile.');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadProfile();
    return () => controller.abort();
  }, [player.id]);

  return (
    <section className="profile-card" aria-labelledby="profile-title">
      <h2 id="profile-title">Player Profile</h2>
      {isLoading && <p role="status">Loading profile...</p>}
      {error && <p role="alert">{error}</p>}
      {profile && (
        <dl>
          <div><dt>Username</dt><dd>{profile.username}</dd></div>
          <div><dt>Player ID</dt><dd>{profile.id}</dd></div>
          <div><dt>Level</dt><dd>{profile.level}</dd></div>
          <div><dt>Experience</dt><dd>{profile.xp} XP</dd></div>
          <div><dt>Coins</dt><dd>{profile.money}</dd></div>
        </dl>
      )}
    </section>
  );
}

export default ProfilePage;
