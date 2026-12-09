import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiFetch } from '../api';
import type { PlayerSession } from './PlayerSession';
import './ProfilePage.css';

interface PlayerProfile {
  id: number;
  username: string;
  level: number;
  xp: number;
  money: number;
  avatar_path: string;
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
    && typeof value.money === 'number'
    && 'avatar_path' in value
    && typeof value.avatar_path === 'string';
}

const MAX_AVATAR_SIZE = 2 * 1024 * 1024;

interface ProfilePageProps {
  player: PlayerSession;
  onPlayerUpdate: (player: PlayerSession) => void;
  onAvatarUpdated: () => void;
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string') {
      return body.message;
    }
  } catch {
    // Not JSON: use the fallback message.
  }
  return fallback;
}

function ProfilePage({ player, onPlayerUpdate, onAvatarUpdated }: ProfilePageProps) {
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarMessage, setAvatarMessage] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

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
        setUsername(result.username);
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

  async function handleUsernameSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setError('Username cannot be empty.');
      setSaveMessage(null);
      return;
    }

    setError(null);
    setSaveMessage(null);
    setIsSaving(true);
    try {
      const response = await apiFetch(`/api/players/${player.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUsername }),
      });
      if (!response.ok) {
        throw new Error(await readErrorMessage(
          response,
          `Could not update username (HTTP ${response.status}).`,
        ));
      }

      const result: unknown = await response.json();
      if (!isPlayerProfile(result) || result.id !== player.id) {
        throw new Error('The server returned an unexpected player profile.');
      }

      setProfile(result);
      setUsername(result.username);
      onPlayerUpdate({ id: result.id, username: result.username });
      setSaveMessage('Username updated.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update username.');
    } finally {
      setIsSaving(false);
    }
  }

  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setAvatarFile(file);
    setAvatarError(null);
    setAvatarMessage(null);

    if (file && file.size > MAX_AVATAR_SIZE) {
      setAvatarFile(null);
      setAvatarError('Avatar must be 2 MB or less.');
    }
  }

  async function handleAvatarSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!avatarFile) return;

    setAvatarError(null);
    setAvatarMessage(null);
    setIsUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append('avatar', avatarFile);
      const response = await apiFetch(`/api/players/${player.id}/avatar`, {
        method: 'PUT',
        body: formData,
      });
      if (!response.ok) {
        throw new Error(await readErrorMessage(
          response,
          `Could not upload profile picture (HTTP ${response.status}).`,
        ));
      }

      const result: unknown = await response.json();
      if (!isPlayerProfile(result) || result.id !== player.id) {
        throw new Error('The server returned an unexpected player profile.');
      }

      setProfile(result);
      setAvatarFile(null);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      onAvatarUpdated();
      setAvatarMessage('Profile picture updated.');
    } catch (uploadError) {
      setAvatarError(uploadError instanceof Error ? uploadError.message : 'Could not upload profile picture.');
    } finally {
      setIsUploadingAvatar(false);
    }
  }

  return (
    <section className="profile-card" aria-labelledby="profile-title">
      <h2 id="profile-title">Player Profile</h2>
      {isLoading && <p role="status">Loading profile...</p>}
      {error && <p role="alert">{error}</p>}
      {profile && (
        <>
          <form className="profile-avatar-form" onSubmit={handleAvatarSubmit}>
            <img
              className="profile-avatar"
              src={profile.avatar_path}
              alt={`${profile.username}'s profile`}
            />
            <label htmlFor="profile-avatar">Profile picture</label>
            <input
              ref={avatarInputRef}
              id="profile-avatar"
              name="avatar"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarChange}
              disabled={isUploadingAvatar}
            />
            <button className="save-button" type="submit" disabled={!avatarFile || isUploadingAvatar}>
              {isUploadingAvatar ? 'Uploading...' : 'Upload picture'}
            </button>
            {avatarError && <p role="alert">{avatarError}</p>}
            {avatarMessage && <p role="status">{avatarMessage}</p>}
          </form>
          <form className="profile-username-form" onSubmit={handleUsernameSubmit}>
            <label htmlFor="profile-username">Username</label>
            <input
              id="profile-username"
              name="username"
              autoComplete="username"
              maxLength={32}
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              disabled={isSaving}
            />
            <button className="save-button" type="submit" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save username'}
            </button>
            {saveMessage && <p role="status">{saveMessage}</p>}
          </form>
          <dl>
            <div><dt>Player ID</dt><dd>{profile.id}</dd></div>
            <div><dt>Level</dt><dd>{profile.level}</dd></div>
            <div><dt>Experience</dt><dd>{profile.xp} XP</dd></div>
            <div><dt>Coins</dt><dd>{profile.money}</dd></div>
          </dl>
        </>
      )}
    </section>
  );
}

export default ProfilePage;
