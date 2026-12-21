export type Screen = 'menu' | 'game-mode' | 'new-game' | 'stats' | 'shop' | 'profile' | 'achievement' | 'inventory' | 'leaderboard' | 'friends' | 'privacy';

export function isScreen(value: unknown): value is Screen {
    switch (value) {
        case 'menu':
        case 'game-mode':
        case 'new-game':
        case 'stats':
        case 'shop':
        case 'profile':
        case 'achievement':
        case 'inventory':
        case 'leaderboard':
        case 'friends':
        case 'privacy':
            return true;
        default:
            return false;
    }
}
