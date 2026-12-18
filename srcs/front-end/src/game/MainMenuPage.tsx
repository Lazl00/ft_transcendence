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
  unreadMessageCount: number;
  onLogout: () => void;
}

  interface PlayerBalance {
    id: number;
    money: number;
    xp: number;
  }

  function isPlayerBalance(value: unknown): value is PlayerBalance {
    return typeof value === 'object'
      && value !== null
      && 'id' in value
      && typeof value.id === 'number'
      && 'money' in value
      && typeof value.money === 'number';
  }

function MainMenuPage({
  onSelectView,
  screen,
  player,
  onLogout,
  balanceRefreshKey,
  unreadMessageCount,
}: HomeScreenProps) {
  const [coinCount, setCoinCount] = useState<number | null>(null);
  const [isLoadingCoins, setIsLoadingCoins] = useState(true);
  const [experience, setExperience] = useState<number | null>(null);
  const [isLoadingExperience, setIsLoadingExperience] = useState(true);
  const [coinError, setCoinError] = useState<string | null>(null);
  const [experienceError, setExperienceError] = useState<string | null>(null);
  const [isSmallScreen, setIsSmallScreen] = useState(() => window.innerWidth < 1200);

  useEffect(() => {
    const handleResize = () => setIsSmallScreen(window.innerWidth < 1200);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

    useEffect(() => {
      const controller = new AbortController();

      async function loadCoinCount() {
        setIsLoadingCoins(true);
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
        } catch (loadError) {
          if (controller.signal.aborted) return;
          setCoinError(loadError instanceof Error ? loadError.message : 'Could not load player balance.');
        } finally {
          if (!controller.signal.aborted) {
            setIsLoadingCoins(false);
            setIsLoadingExperience(false);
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
          <span className="nav-button-wrapper">
            <button
              className="menu-button nav-button"
              type="button"
              aria-label="Friends and chat"
              title="Friends and chat"
              onClick={() => onSelectView('friends')}
            >
              <i className="fa-solid fa-user-group"></i>
            </button>
            {unreadMessageCount > 0 && (
              <span className="nav-unread-count" aria-label={`${unreadMessageCount} unread notifications`}>
                {unreadMessageCount > 99 ? '99+' : unreadMessageCount}
              </span>
            )}
          </span>
          <button className="menu-button nav-button" onClick={() => onSelectView('stats')}><i className="fa-solid fa-list"></i></button>
          <button className="menu-button nav-button" onClick={() => onSelectView('shop')}><i className="fa-solid fa-cart-shopping"></i></button>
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
        {screen !== 'new-game' && !isSmallScreen && (
          <h1 className="home-title">
            <button className="title-home-button" type="button" onClick={() => onSelectView('menu')}>
              Pokipo
            </button>
          </h1>
        )}
        {(screen === 'new-game' || isSmallScreen) && (
          <p className="small-title">
            <button className="title-home-button" type="button" onClick={() => onSelectView('menu')}>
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
            <img className="player-avatar" src={player.avatar_path} alt={`${player.username}'s avatar`} />
          </button>
          <p className="experience" aria-label={`${player.username}'s experience`}>
            {isLoadingExperience ? '...' : experience === null ? '—' : experience}
          </p>
          <p className="experience">XP </p>
          <p className="coin-count" aria-label={`${player.username}'s coins`}>
            {isLoadingCoins ? '...' : coinCount === null ? '—' : coinCount}
          </p>
          <img className="coin-icon" src="/imgs/money/money.png" alt="Pokipo Logo" />
        </div>
        {coinError && <p role="alert">{coinError}</p>}
        {experienceError && <p role="alert">{experienceError}</p>}
      </div>
      {screen === 'menu' && (
        <button className="menu-button play-button" onClick={() => onSelectView('game-mode')}><i className="fa-solid fa-play"></i></button>
      )}
    </div>
    );
  };

  export default MainMenuPage;