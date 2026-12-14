import { useState, useCallback } from 'react';
import Game from './Game';
import OnlineLobby from './OnlineLobby';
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

function HomePage({ player, onLogout, onPlayerUpdate }: HomePageProps) {
    const [currentView, setCurrentView] = useState<Screen>('menu');
    const [balanceRefreshKey, setCounter] = useState(0); // Dummy state to force re-render when needed
    // Which game the 'new-game' screen shows: the solo game or the online lobby (matchmaking + race)
    const [gameKind, setGameKind] = useState<'solo' | 'online'>('solo');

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
                            <button
                                className="mode-button"
                                type="button"
                                onClick={() => { setGameKind('solo'); setCurrentView('new-game'); }}
                            >
                                <i className="fa-solid fa-user"></i>
                                <span>Solo</span>
                            </button>
                            <button
                                className="mode-button"
                                type="button"
                                onClick={() => { setGameKind('online'); setCurrentView('new-game'); }}
                            >
                                <i className="fa-solid fa-globe"></i>
                                <span>Online</span>
                            </button>
                        </div>
                    </section>
                    <button className="back-button" onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'new-game':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={onLogout} balanceRefreshKey={balanceRefreshKey} />
                    {/* <ColorGrid map={placeholderMap} /> */}
                    {gameKind === 'online' ? (
                        // The lobby has its own Back / Forfeit button: leaving closes the socket, the server handles the forfeit
                        <OnlineLobby
                            playerId={player.id}
                            onResultSaved={onResultSaved}
                            onExit={() => { setGameKind('solo'); setCurrentView('menu'); }}
                        />
                    ) : (
                        <>
                            <Game playerId={player.id} onResultSaved={onResultSaved} />
                            <button className="back-button" onClick={() => setCurrentView('menu')}>Back</button>
                        </>
                    )}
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
                    <ProfilePage player={player} onPlayerUpdate={onPlayerUpdate} />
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
