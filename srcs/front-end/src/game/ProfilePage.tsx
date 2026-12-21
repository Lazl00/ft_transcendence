import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../api';
import type { PlayerSession } from './PlayerSession';
import type { Screen } from './PageTypes';

interface PlayerProfile {
  id: number;
  username: string;
  level: number;
  xp: number;
  money: number;
  avatar_path: string;
  email: string;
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
    && typeof value.avatar_path === 'string'
    && 'email' in value
    && typeof value.email === 'string';
}

interface ProfilePageProps {
  player: PlayerSession;
  onPlayerUpdate: (player: PlayerSession) => void;
  onSelectView: (view: Screen) => void;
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

function ProfilePage({ player, onPlayerUpdate, onSelectView }: ProfilePageProps) {
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState<string | null>(null);
  const [email, setEmail] = useState('');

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
        setEmail(result.email);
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
      onPlayerUpdate({
        id: result.id,
        username: result.username,
        avatar_path: result.avatar_path,
      });
      setSaveMessage('Username updated.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update username.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Email cannot be empty.');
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
        body: JSON.stringify({ email: trimmedEmail }),
      });
      if (!response.ok) {
        throw new Error(await readErrorMessage(
          response,
          `Could not update email (HTTP ${response.status}).`,
        ));
      }

      const result: unknown = await response.json();
      if (!isPlayerProfile(result) || result.id !== player.id) {
        throw new Error('The server returned an unexpected player profile.');
      }

      setProfile(result);
      setEmail(result.email);
      onPlayerUpdate({
        id: result.id,
        username: result.username,
        avatar_path: result.avatar_path,
      });
      setSaveMessage('Email updated.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update email.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleAvatarSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fileInput = event.currentTarget.querySelector<HTMLInputElement>('input[name="avatar"]');
    const file = fileInput?.files?.[0];

    if (!file) {
      setError('Choose an avatar image to upload.');
      setAvatarMessage(null);
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setError('Avatar must be 2 MB or less.');
      setAvatarMessage(null);
      return;
    }

    if (file.type && !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Avatar must be a PNG, JPEG or WEBP image.');
      setAvatarMessage(null);
      return;
    }

    setError(null);
    setAvatarMessage(null);
    setIsUploading(true);
    try {
      const body = new FormData();
      body.append('avatar', file);

      const response = await apiFetch(`/api/players/${player.id}/avatar`, {
        method: 'PUT',
        body,
      });
      if (!response.ok) {
        throw new Error(await readErrorMessage(
          response,
          `Could not update avatar (HTTP ${response.status}).`,
        ));
      }

      const result: unknown = await response.json();
      if (!isPlayerProfile(result) || result.id !== player.id) {
        throw new Error('The server returned an unexpected player profile.');
      }

      setProfile(result);
      onPlayerUpdate({
        id: result.id,
        username: result.username,
        avatar_path: result.avatar_path,
      });
      setAvatarMessage('Avatar updated.');
      if (fileInput) fileInput.value = '';
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Could not update avatar.');
    } finally {
      setIsUploading(false);
    }
  }

  const formFieldClassName = 'box-border w-full p-3 [font:inherit]';
  const saveButtonClassName = `${formFieldClassName} mb-[10px] border-0 bg-[#319490] text-white cursor-pointer disabled:cursor-wait disabled:opacity-70`;

  return (
    <section
      className="min-w-[min(24rem,90vw)] bg-[#29344e] p-6 text-white"
      aria-labelledby="profile-title"
    >
      <h2 id="profile-title" className="m-0 text-center text-[1.5rem] tracking-[0] uppercase text-white">
        Player Profile
      </h2>
      {isLoading && <p role="status">Loading profile...</p>}
      {error && <p role="alert">{error}</p>}
      {profile && (
        <>
          <div className="mt-6 flex items-start gap-6 max-[520px]:flex-col">
            <img
              className="h-32 w-32 flex-none rounded-full object-cover"
              src={profile.avatar_path}
              alt={`${profile.username}'s avatar`}
            />
            <form className="grid min-w-0 flex-1 gap-3" onSubmit={handleAvatarSubmit}>
              <label htmlFor="profile-avatar">Upload a new avatar</label>
              <input
                id="profile-avatar"
                name="avatar"
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                className={formFieldClassName}
                disabled={isUploading}
              />
              <p className="m-0">PNG, JPEG or WEBP, up to 2 MB.</p>
              <button className={saveButtonClassName} type="submit" disabled={isUploading}>
                {isUploading ? 'Uploading...' : 'Upload avatar'}
              </button>
              {avatarMessage && <p className="m-0" role="status">{avatarMessage}</p>}
            </form>
          </div>
          <form className="mt-6 grid gap-3" onSubmit={handleUsernameSubmit}>
            <label htmlFor="profile-username">Username</label>
            <input
              id="profile-username"
              name="username"
              className={`${formFieldClassName} min-w-0`}
              autoComplete="username"
              maxLength={32}
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              disabled={isSaving}
            />
            <button className={saveButtonClassName} type="submit" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save username'}
            </button>
            {saveMessage && <p role="status">{saveMessage}</p>}
          </form>
          <form className="mt-6 grid gap-3" onSubmit={handleEmailSubmit}>
            <label htmlFor="profile-email">Email</label>
            <input
              id="profile-email"
              name="email"
              type="email"
              className={`${formFieldClassName} min-w-0`}
              autoComplete="email"
              maxLength={254}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={isSaving}
            />
            <button className={saveButtonClassName} type="submit" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save email'}
            </button>
            {saveMessage && <p role="status">{saveMessage}</p>}
          </form>
          <dl className="grid gap-3">
            <div className="flex justify-between gap-4">
              <dt className="text-[#319490]">Player ID</dt>
              <dd className="m-0">{profile.id}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#319490]">Level</dt>
              <dd className="m-0">{profile.level}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#319490]">Experience</dt>
              <dd className="m-0">{profile.xp} XP</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#319490]">Coins</dt>
              <dd className="m-0">{profile.money}</dd>
            </div>
          </dl>
        </>
      )}
      <button
        className={`${saveButtonClassName} mt-6`}
        type="button"
        onClick={() => onSelectView('privacy')}
      >
        Privacy Policy
      </button>
    </section>
  );
}

export default ProfilePage;
