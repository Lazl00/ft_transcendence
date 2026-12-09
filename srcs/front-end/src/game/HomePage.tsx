import { useState, useCallback, useEffect } from 'react';
import Game from './Game';
import './HomePage.css';
//import ColorGrid, { placeholderMap } from './ColorGrid';
import MainMenuPage from './MainMenuPage';
import StatsPage from './StatsPage';
import type { Screen } from './PageTypes';
import ShopPage from './ShopPage';
import type { PlayerSession } from './PlayerSession';
import ProfilePage from './ProfilePage';
import Achievements from './Achievement';
import InventoryPage from './InventoryPage';
import LeaderboardPage from './LeaderboardPage';

// The HomePage component manages the navigation between different screens of the game.
interface HomePageProps {
    player: PlayerSession;
    onLogout: () => void;
    onPlayerUpdate: (player: PlayerSession) => void;
}

const screens: Screen[] = [
    'menu',
    'game-mode',
    'new-game',
    'replay',
    'stats',
    'shop',
    'profile',
    'achievement',
    'inventory',
    'leaderboard',
];

function isScreen(value: string | null): value is Screen {
    return screens.some((screen) => screen === value);
}

function HomePage({ player, onLogout, onPlayerUpdate }: HomePageProps) {
    const storageKey = `transcendence.currentView.${player.id}`;
    const [currentView, setCurrentView] = useState<Screen>(() => {
        const savedView = window.sessionStorage.getItem(storageKey);
        return isScreen(savedView) ? savedView : 'menu';
    });
    const [balanceRefreshKey, setCounter] = useState(0); // Dummy state to force re-render when needed

    useEffect(() => {
        window.sessionStorage.setItem(storageKey, currentView);
    }, [currentView, storageKey]);

    const onResultSaved = useCallback(() => setCounter((prev) => prev + 1), []); // Function to force re-render

    // Function to render the appropriate screen based on the current state
    const renderScreen = () => {
        // Pass the same selected player into each screen that shows player-specific information.
        switch (currentView) {
            case 'menu':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />
                </>;
            case 'game-mode':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />
                    <section className="game-mode-selection" aria-labelledby="game-mode-title">
                        <h2 id="game-mode-title">Choose a game mode</h2>
                        <div className="game-mode-options">
                            <button className="menu-button" onClick={() => setCurrentView('new-game')}>
                                Solo
                            </button>
                            <button className="menu-button" type="button" disabled>
                                Online (coming soon)
                            </button>
                        </div>
                    </section>
                    <button className="back-button" onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'new-game':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />
                    {/* <ColorGrid map={placeholderMap} /> */}
					<Game playerId={player.id} onResultSaved={onResultSaved} />
                    <button className="back-button" onClick={() => setCurrentView('menu')}>Back</button>;
                </>;
            case 'replay':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />
                    <h2>Replay</h2>
                    <button className="back-button" onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'achievement':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />
                    <Achievements player={player} />
                    <button className="back-button" onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'leaderboard':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />
                    <LeaderboardPage />
                    <button className="back-button" onClick={() => setCurrentView('menu')}>Back</button>
                </>;    
            case 'stats':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />
                    <h2>Stats Screen</h2>
                    <StatsPage player={player} />
                    <button className="back-button" onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'shop':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />
                    <ShopPage player={player} onPurchase={onResultSaved} />
                    <button className="back-button" onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'inventory':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />
                    <InventoryPage player={player} />
                    <button className="back-button" onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'profile':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />
                    <ProfilePage
                        player={player}
                        onPlayerUpdate={onPlayerUpdate}
                        onAvatarUpdated={onResultSaved}
                    />
                    <button className="back-button" onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            default:
                return <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />;
        }
    };

    // Rendering the HomePage component with the current screen and title
    return (
        <div className="home-page">
            {renderScreen()}
        </div>
    );
}

export default HomePage;
