export type Screen = 'menu' | 'game-mode' | 'new-game' | 'replay' | 'stats' | 'shop' | 'profile' | 'achievement' | 'inventory' | 'leaderboard' | 'friends';

export function isScreen(value: unknown): value is Screen {
    switch (value) {
        case 'menu':
        case 'game-mode':
        case 'new-game':
        case 'replay':
        case 'stats':
        case 'shop':
        case 'profile':
        case 'achievement':
        case 'inventory':
        case 'leaderboard':
        case 'friends':
            return true;
        default:
            return false;
    }
}
