import { useState, useCallback, useEffect } from 'react';
import Game from './Game';
import OnlineLobby from './OnlineLobby';
//import ColorGrid, { placeholderMap } from './ColorGrid';
import MainMenuPage from './MainMenuPage';
import StatsPage from './StatsPage';
import { isScreen, type Screen } from './PageTypes';
import ShopPage from './ShopPage';
import type { PlayerSession } from './PlayerSession';
import ProfilePage from './ProfilePage';
import Achievements from './Achievement';
import InventoryPage from './InventoryPage';
import LeaderboardPage from './LeaderboardPage';
import FriendsPage from './FriendsPage';
import { isChatMessage, type ChatMessage } from './ChatMessage';
import { isFriendRequestEvent } from './FriendRequest';
import { apiFetch } from '../api';

// The HomePage component manages the navigation between different screens of the game.
interface HomePageProps {
    player: PlayerSession;
    onLogout: () => void;
    onPlayerUpdate: (player: PlayerSession) => void;
}

interface PresenceEvent {
    type: 'presence';
    player_id: number;
    is_online: boolean;
}

interface TypingEvent {
    type: 'typing';
    sender_id: number;
    recipient_id: number;
    is_typing: boolean;
}

const SCREEN_STORAGE_PREFIX = 'pokipo.screen.';

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isFriendSummary(value: unknown): value is {
    invite_status: 'pending' | 'accepted';
    sent_by_me: boolean;
} {
    return isRecord(value)
        && (value.invite_status === 'pending' || value.invite_status === 'accepted')
        && typeof value.sent_by_me === 'boolean';
}

function isPresenceEvent(value: unknown): value is PresenceEvent {
    return isRecord(value)
        && value.type === 'presence'
        && typeof value.player_id === 'number'
        && typeof value.is_online === 'boolean';
}

function isTypingEvent(value: unknown): value is TypingEvent {
    return isRecord(value)
        && value.type === 'typing'
        && typeof value.sender_id === 'number'
        && typeof value.recipient_id === 'number'
        && typeof value.is_typing === 'boolean';
}

function getStoredScreen(playerId: number): Screen {
    try {
        const storedScreen = sessionStorage.getItem(`${SCREEN_STORAGE_PREFIX}${playerId}`);
        return isScreen(storedScreen) ? storedScreen : 'menu';
    } catch {
        return 'menu';
    }
}

function HomePage({ player, onLogout, onPlayerUpdate }: HomePageProps) {
    const [currentView, setCurrentView] = useState<Screen>(() => getStoredScreen(player.id));
    const [balanceRefreshKey, setCounter] = useState(0); // Dummy state to force re-render when needed
    // Which game the 'new-game' screen shows: the solo game or the online lobby (matchmaking + race)
    const [gameKind, setGameKind] = useState<'solo' | 'online'>('solo');
    const [incomingMessage, setIncomingMessage] = useState<ChatMessage | null>(null);
    const [unreadCounts, setUnreadCounts] = useState<ReadonlyMap<number, number>>(new Map());
    const [pendingFriendRequestCount, setPendingFriendRequestCount] = useState(0);
    const [friendRequestRefreshKey, setFriendRequestRefreshKey] = useState(0);
    const [presenceRefreshKey, setPresenceRefreshKey] = useState(0); // Dummy state to force re-render when presence changes
    const [incomingTyping, setIncomingTyping] = useState<TypingEvent | null>(null);

    const onResultSaved = useCallback(() => setCounter((prev) => prev + 1), []); // Function to force re-render

    const handleLogout = useCallback(() => {
        try {
            sessionStorage.removeItem(`${SCREEN_STORAGE_PREFIX}${player.id}`);
        } catch {
            // Logout still proceeds when browser storage is unavailable.
        }
        onLogout();
    }, [onLogout, player.id]);

    useEffect(() => {
        try {
            sessionStorage.setItem(`${SCREEN_STORAGE_PREFIX}${player.id}`, currentView);
        } catch {
            // The in-memory navigation still works when browser storage is unavailable.
        }
    }, [currentView, player.id]);

    const markConversationRead = useCallback((senderId: number) => {
        setUnreadCounts((current) => {
            if (!current.has(senderId)) return current;
            const next = new Map(current);
            next.delete(senderId);
            return next;
        });
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        async function loadPendingFriendRequests() {
            try {
                const response = await apiFetch(`/api/players/${player.id}/friends`, {
                    signal: controller.signal,
                });
                if (!response.ok) return;
                const result: unknown = await response.json();
                if (!Array.isArray(result) || !result.every(isFriendSummary)) return;
                if (controller.signal.aborted) return;
                setPendingFriendRequestCount(result.filter((friend) =>
                    friend.invite_status === 'pending' && !friend.sent_by_me
                ).length);
            } catch {
                // Keep the live notification count when the initial request cannot be loaded.
            }
        }
        void loadPendingFriendRequests();
        return () => controller.abort();
    }, [player.id]);

    useEffect(() => {
        const events = new EventSource('/api/chat/events');
        events.onmessage = (event) => {
            let payload: unknown;
            try {
                payload = JSON.parse(event.data);
            } catch {
                return;
            }
            if (isFriendRequestEvent(payload) && payload.recipient_id === player.id) {
                setPendingFriendRequestCount((count) => count + 1);
                setFriendRequestRefreshKey((key) => key + 1);
                return;
            }
            if (isPresenceEvent(payload)) {
                setPresenceRefreshKey((key) => key + 1);
                return;
            }
            if (isTypingEvent(payload) && payload.recipient_id === player.id) {
                setIncomingTyping(payload);
                return;
            }
            if (!isChatMessage(payload) || payload.recipient_id !== player.id) return;

            setIncomingMessage(payload);
            setUnreadCounts((current) => {
                const next = new Map(current);
                next.set(payload.sender_id, (next.get(payload.sender_id) ?? 0) + 1);
                return next;
            });
        };
        return () => {
            events.onmessage = null;
            events.close();
        };
    }, [player.id]);

    const unreadMessageCount = Array.from(unreadCounts.values())
        .reduce((total, count) => total + count, 0);
    const notificationCount = unreadMessageCount + pendingFriendRequestCount;

    const handleFriendRequestHandled = useCallback(() => {
        setPendingFriendRequestCount((count) => Math.max(0, count - 1));
    }, []);

    const backButtonClassName = '[font-family:inherit] mt-4 mb-8 h-auto w-auto rounded-xl border-0 bg-[#319490] px-8 py-4 text-base font-bold text-white cursor-pointer [transition:background-color_0.2s,transform_0.1s] hover:bg-[#26706d] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2';
    const modeButtonClassName = '[font-family:inherit] flex min-w-40 flex-col items-center justify-center gap-4 rounded-xl border-0 bg-[#319490] px-8 py-6 text-base font-bold text-white cursor-pointer [transition:background-color_0.2s,transform_0.1s] hover:bg-[#26706d] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2';

    // Function to render the appropriate screen based on the current state
    const renderScreen = () => {
        // Pass the same selected player into each screen that shows player-specific information.
        switch (currentView) {
            case 'menu':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />
                </>;
            case 'game-mode':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />
                    <section className="flex flex-col items-center gap-8 px-4 py-8" aria-labelledby="game-mode-title">
                        <h2 id="game-mode-title" className="m-0 text-center text-[1.5rem] tracking-[0] uppercase text-white">
                            Choose a game mode
                        </h2>
                        <div className="flex flex-wrap justify-center gap-4">
                            <button
                                className={modeButtonClassName}
                                type="button"
                                onClick={() => { setGameKind('solo'); setCurrentView('new-game'); }}
                            >
                                <i className="fa-solid fa-user text-5xl"></i>
                                <span>Solo</span>
                            </button>
                            <button
                                className={modeButtonClassName}
                                type="button"
                                onClick={() => { setGameKind('online'); setCurrentView('new-game'); }}
                            >
                                <i className="fa-solid fa-globe text-5xl"></i>
                                <span>Online</span>
                            </button>
                        </div>
                    </section>
                    <button className={backButtonClassName} onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'new-game':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />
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
                            <button className={backButtonClassName} onClick={() => setCurrentView('menu')}>Back</button>
                        </>
                    )}
                </>;
            case 'achievement':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />
                    <Achievements player={player} />
                    <button className={backButtonClassName} onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'leaderboard':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />
                    <LeaderboardPage />
                    <button className={backButtonClassName} onClick={() => setCurrentView('menu')}>Back</button>
                </>;    
            case 'stats':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />
                    <h2 className="m-0 text-center text-[1.5rem] tracking-[0] uppercase text-white">Stats Screen</h2>
                    <StatsPage player={player} />
                    <button className={backButtonClassName} onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'shop':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />
                    <ShopPage player={player} onPurchase={onResultSaved} />
                    <button className={backButtonClassName} onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'inventory':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />
                    <InventoryPage player={player} />
                    <button className={backButtonClassName} onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'profile':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />
                    <ProfilePage player={player} onPlayerUpdate={onPlayerUpdate} onSelectView={setCurrentView} />
                    <button className={backButtonClassName} onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'friends':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />
                    <FriendsPage
                        player={player}
                        incomingMessage={incomingMessage}
                        unreadCounts={unreadCounts}
                        onMarkConversationRead={markConversationRead}
                        friendRequestRefreshKey={friendRequestRefreshKey}
                        onFriendRequestHandled={handleFriendRequestHandled}
                        presenceRefreshKey={presenceRefreshKey}
                        incomingTyping={incomingTyping}
                    />
                    <button className={backButtonClassName} onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            case 'privacy':
                return <>
                    <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />
                    <section className="flex flex-col items-center gap-8 px-4 py-8" aria-labelledby="privacy-title">
                        <h2 id="privacy-title" className="m-0 text-center text-[1.5rem] tracking-[0] uppercase text-white">
                            Privacy Policy
                        </h2>
                        <div className="max-w-3xl text-white bg-[#1e1e1e] p-6 rounded-lg shadow-md">
                            <p>
                                • Data collected:<br />

                                Apart from the data asked when registering your account (name, email, password), nothing else is collected.<br />
                                <br />    
                                • How and why it’s used:<br />
                                                
                                The collected data is only used for running the game.<br />
                                <br />
                                • Sharing and transfers:<br />
                                                
                                Your data isn't shared with any third parties or service providers.<br />
                                <br />
                                • Storage and retention:<br />
                                                
                                We do not store your password as plain text. Your password is encrypted (hash and salt) and everything is self hosted.
                                Your data will be kept until the game goes out of BETA, the current date is 01/01/2027<br />
                                <br />             
                                • Your rights and contacts:<br />
                                                
                                To delete your account, send an email at this address using the email you used to register your account : edrouet@student.42.fr
                            </p>
                        </div>
                    </section>
                    <button className={backButtonClassName} onClick={() => setCurrentView('menu')}>Back</button>
                </>;
            default:
                return <MainMenuPage onSelectView={setCurrentView} screen={currentView} player={player} onLogout={handleLogout} balanceRefreshKey={balanceRefreshKey} unreadMessageCount={notificationCount} />;
        }
    };

    // Rendering the HomePage component with the current screen and title
    return (
        <div className="flex w-full flex-col items-center [font-family:'Press_Start_2P',_monospace]">
            {renderScreen()}
        </div>
    );
}

export default HomePage;
