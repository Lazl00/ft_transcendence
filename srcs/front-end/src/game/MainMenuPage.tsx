import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
import './MainMenuPage.css';
import type { Screen } from './PageTypes';
import type { PlayerSession } from './PlayerSession';

interface HomeScreenProps {
  onSelectView: (view: Screen) => void;
  screen: Screen;
  player: PlayerSession;
  balanceRefreshKey: number;
  onLogout: () => void;
}

interface PlayerBalance {
  id: number;
  money: number;
  xp: number;
  avatar_path: string;
}

function isPlayerBalance(value: unknown): value is PlayerBalance {
  return typeof value === 'object'
    && value !== null
    && 'id' in value
    && typeof value.id === 'number'
    && 'money' in value
    && typeof value.money === 'number'
    && 'avatar_path' in value
    && typeof value.avatar_path === 'string';
}

function MainMenuPage({ onSelectView, screen, player, onLogout, balanceRefreshKey }: HomeScreenProps) {
  const [coinCount, setCoinCount] = useState<number | null>(null);
  const [isLoadingCoins, setIsLoadingCoins] = useState(true);
  const [experience, setExperience] = useState<number | null>(null);
  const [isLoadingExperience, setIsLoadingExperience] = useState(true);
  const [coinError, setCoinError] = useState<string | null>(null);
  const [experienceError, setExperienceError] = useState<string | null>(null);
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [isLoadingAvatar, setIsLoadingAvatar] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    async function loadCoinCount() {
      setIsLoadingCoins(true);
      setIsLoadingAvatar(true);
      setCoinError(null);

      try {
        // Fetch by the logged-in player's ID instead of showing the first player's balance.
        const response = await apiFetch(`/api/players/${player.id}`, { signal: controller.signal });

        if (!response.ok) {
          throw new Error(`Could not load player balance (HTTP ${response.status}).`);
        }

        const result: unknown = await response.json();
        if (!isPlayerBalance(result) || result.id !== player.id) {
          throw new Error('The server returned an unexpected player profile.');
        }

        setCoinError(null);
        setCoinCount(result.money);
        setExperienceError(null);
        setExperience(result.xp);
        setAvatarPath(result.avatar_path);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setCoinError(loadError instanceof Error ? loadError.message : 'Could not load player balance.');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingCoins(false);
          setIsLoadingExperience(false);
          setIsLoadingAvatar(false);
        }
      }
    }

    void loadCoinCount();
    return () => controller.abort();
  }, [player.id, balanceRefreshKey]);

  return (
    <div className="home">
      <div className="home-menu">
        <div className="menu-side menu-left">
          <button className="menu-button nav-button" onClick={() => onSelectView('stats')}><i className="fa-solid fa-list"></i></button>
          <button className="menu-button nav-button" onClick={() => onSelectView('replay')}><i className="fa-solid fa-arrow-rotate-left"></i></button>
          <button className="menu-button nav-button" onClick={() => onSelectView('achievement')}><i className="fa-solid fa-trophy"></i></button>
          <button
            className="menu-button nav-button"
            type="button"
            aria-label="Inventory"
            title="Inventory"
            onClick={() => onSelectView('inventory')}
          >
            <i className="fa-solid fa-box"></i>
          </button>
          <button
            className="menu-button nav-button"
            type="button"
            aria-label="Leaderboard"
            title="Leaderboard"
            onClick={() => onSelectView('leaderboard')}
          >
            <i className="fa-solid fa-ranking-star"></i>
          </button>
        </div>
        {screen !== 'new-game' && (
          <h1 className="home-title">
            <button className="title-button" type="button" aria-label="Go to the main menu" onClick={() => onSelectView('menu')}>
              Pokipo
            </button>
          </h1>
        )}
        {screen === 'new-game' && (
          <p className="small-title">
            <button className="title-button" type="button" aria-label="Go to the main menu" onClick={() => onSelectView('menu')}>
              Pokipo
            </button>
          </p>
        )}
        <div className="menu-side menu-right">
          <div className="player-identity">
            <span>{player.username}</span>
            <button className="logout-button" onClick={onLogout}>Log out</button>
          </div>
          <button
            className="player-avatar-button"
            type="button"
            onClick={() => onSelectView('profile')}
            aria-label={`View ${player.username}'s profile`}
          >
            <img className="player-avatar" src={isLoadingAvatar ? "/imgs/skins/skin_base-32x.png" : avatarPath || "/imgs/skins/skin_base-32x.png"} alt="Player avatar" />
          </button>
          <p className="experience" aria-label={`${player.username}'s experience`}>
            {isLoadingExperience ? '...' : experience === null ? '—' : experience}XP 
          </p>
          <p className="coin-count" aria-label={`${player.username}'s coins`}>
            {isLoadingCoins ? '...' : coinCount === null ? '—' : coinCount}
          </p>
          <img className="coin-icon" src="/imgs/money/money.png" alt="Pokipo Logo" />
          <button className="menu-button nav-button" onClick={() => onSelectView('shop')}><i className="fa-solid fa-cart-shopping"></i></button>
        </div>
      </div>
      {coinError && <p role="alert">{coinError}</p>}
      {experienceError && <p role="alert">{experienceError}</p>}
      {screen === 'menu' && (
        <button className="menu-button play-button" onClick={() => onSelectView('game-mode')}><i className="fa-solid fa-play"></i></button>
      )}
    </div>
  );
};

export default MainMenuPage;