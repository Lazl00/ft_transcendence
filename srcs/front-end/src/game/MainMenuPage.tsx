import GameRules from './GameRules';
import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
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
  nextlevelXP: number;
}

function isPlayerBalance(value: unknown): value is PlayerBalance {
  return typeof value === 'object'
    && value !== null
    && 'id' in value
    && typeof value.id === 'number'
    && 'money' in value
    && typeof value.money === 'number'
    && 'xp' in value
    && typeof value.xp === 'number'
    && 'nextlevelXP' in value
    && typeof value.nextlevelXP === 'number'
    && value.nextlevelXP > 0;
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
  const [nextLevelXP, setNextLevelXP] = useState<number | null>(null);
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
        setNextLevelXP(result.nextlevelXP);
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

  const menuButtonClassName = '[font-family:inherit] font-bold text-white bg-[#319490] border-0 cursor-pointer [transition:background-color_0.2s,transform_0.1s] hover:bg-[#26706d] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2';
  const navButtonClassName = (view: Screen) => `${menuButtonClassName} inline-flex w-20 items-center justify-center rounded-none p-4 text-5xl ${screen === view ? 'h-24 -mb-4' : 'h-20'}`;
  const titleButtonClassName = 'border-0 bg-transparent text-inherit cursor-pointer [font:inherit] tracking-[inherit] uppercase focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-4';
  const experienceProgress = experience !== null && nextLevelXP !== null
    ? Math.max(0, Math.min((experience / nextLevelXP) * 100, 100))
    : 0;

  return (
    <div className="flex w-full flex-col items-center gap-12 pb-8">
      <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-[2px]">
        <div className="flex justify-start gap-[2px] max-[1535px]:grid max-[1535px]:grid-cols-[repeat(3,auto)]">
          <span className="relative inline-flex">
            <button
              className={navButtonClassName('friends')}
              type="button"
              aria-label="Friends and chat"
              title="Friends and chat"
              onClick={() => onSelectView('friends')}
            >
              <i className="fa-solid fa-user-group"></i>
            </button>
            {unreadMessageCount > 0 && (
              <span
                className="absolute -top-[0.45rem] -right-[0.45rem] min-w-[1.35rem] pointer-events-none rounded-full border-2 border-[#182033] bg-[#ef4444] p-1 text-center text-white [font:0.65rem_Arial,sans-serif]"
                aria-label={`${unreadMessageCount} unread notifications`}
              >
                {unreadMessageCount > 99 ? '99+' : unreadMessageCount}
              </span>
            )}
          </span>
          <button className={navButtonClassName('stats')} onClick={() => onSelectView('stats')}><i className="fa-solid fa-list"></i></button>
          <button className={navButtonClassName('shop')} onClick={() => onSelectView('shop')}><i className="fa-solid fa-cart-shopping"></i></button>
          <button className={navButtonClassName('achievement')} onClick={() => onSelectView('achievement')}><i className="fa-solid fa-trophy"></i></button>
          <button
            className={navButtonClassName('inventory')}
            type="button"
            aria-label="Inventory"
            title="Inventory"
            onClick={() => onSelectView('inventory')}
          >
            <i className="fa-solid fa-box"></i>
          </button>
          <button
            className={navButtonClassName('leaderboard')}
            type="button"
            aria-label="Leaderboard"
            title="Leaderboard"
            onClick={() => onSelectView('leaderboard')}
          >
            <i className="fa-solid fa-ranking-star"></i>
          </button>
        </div>

        {screen !== 'new-game' && !isSmallScreen && (
          <h1 className="m-0 text-center text-[5rem] leading-[1.4] tracking-[0] uppercase text-[#1d5f63]">
            <button className={titleButtonClassName} type="button" onClick={() => onSelectView('menu')}>
              Pokipo
            </button>
          </h1>
        )}
        {(screen === 'new-game' || isSmallScreen) && (
          <p className="m-0 text-center text-[2.5rem] leading-[1.4] tracking-[0] uppercase text-[#1d5f63]">
            <button className={titleButtonClassName} type="button" onClick={() => onSelectView('menu')}>
              Pokipo
            </button>
          </p>
        )}
        <div className="flex items-center justify-end gap-2 px-2">
          <button
            className="flex cursor-pointer items-center gap-3 rounded-xl border-0 bg-[#319490] py-2 pr-4 pl-2 text-left text-white [font-family:inherit] [transition:background-color_0.2s,transform_0.1s] hover:bg-[#26706d] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
            type="button"
            onClick={() => onSelectView('profile')}
            aria-label={`View ${player.username}'s profile`}
            title="View profile"
          >
            <img
              className="h-14 w-14 rounded-full border-2 border-white/80 object-cover"
              src={player.avatar_path}
              alt=""
            />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-sm font-bold [overflow-wrap:anywhere]">{player.username}</span>
              <span className="flex items-center gap-3 text-xs">
                <span aria-label={`${player.username}'s experience`}>
                  <span className="font-bold text-[#d6f5f2]">
                    {isLoadingExperience ? '...' : experience === null ? '—' : experience}
                  </span>{' '}XP
                </span>
                <span className="flex items-center gap-1" aria-label={`${player.username}'s coins`}>
                  <span className="font-bold text-[#f2a516]">
                    {isLoadingCoins ? '...' : coinCount === null ? '—' : coinCount}
                  </span>
                  <img className="h-4 w-4" src="/imgs/money/money.png" alt="" />
                </span>
              </span>
              {!isLoadingExperience && experience !== null && nextLevelXP !== null && (
                <span className="flex flex-col gap-1">
                  <span className="text-[0.6rem] text-white/80">{experience} / {nextLevelXP} XP</span>
                  <span
                    className="h-2 w-full overflow-hidden rounded-full bg-[#1f3b4d]"
                    role="progressbar"
                    aria-label="Experience to next level"
                    aria-valuemin={0}
                    aria-valuemax={nextLevelXP}
                    aria-valuenow={Math.max(0, Math.min(experience, nextLevelXP))}
                  >
                    <span
                      className="block h-full bg-[#d6f5f2] transition-[width]"
                      style={{ width: `${experienceProgress}%` }}
                    />
                  </span>
                </span>
              )}
            </span>
          </button>

          <button
            className="cursor-pointer rounded-lg border-0 bg-transparent p-3 text-[#1f3b4d] hover:text-white focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
            type="button"
            onClick={onLogout}
            aria-label="Log out"
            title="Log out"
          >
            <i className="fa-solid fa-right-from-bracket"></i>
          </button>
        </div>
        {coinError && <p role="alert">{coinError}</p>}
        {experienceError && <p role="alert">{experienceError}</p>}
      </div>

      {screen === 'menu' && (
        <button
          className={`${menuButtonClassName} h-auto w-auto rounded-lg px-20 pt-8 pb-10 text-[5rem] [text-shadow:0_2px_10px_rgb(40,104,102)]`}
          onClick={() => onSelectView('game-mode')}
        >
          <i className="fa-solid fa-play"></i>
        </button>
      )}
      {screen === 'menu' && <GameRules />}
    </div>
  );
}

export default MainMenuPage;