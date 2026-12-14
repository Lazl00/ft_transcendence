// WebSocket protocol between the game client and the server.
// KEEP THIS FILE IDENTICAL in backend/protocol.ts and frontend/online/protocol.ts.

export type Facing = 1 | -1;

// What the client reports ~20 times per second while racing
export type PositionUpdate = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    facing: Facing;
    dashing: boolean;
    gliding: boolean;
    onFloor: boolean;
};

export type OpponentInfo = { id: number; username: string; avatar_path: string };

export type AchievementUnlocked = {
    id: number; name: string; unlock_condition: string; stat: string; threshold: number; acquired_at: string;
};

// finished      : somebody crossed the finish line (winnerId set)
// opponent_left : the opponent disconnected (winnerId = you if the race had started, null if not)
// timeout       : nobody finished in time (match canceled)
// canceled      : the match never started (a player failed to load, ...)
export type EndReason = 'finished' | 'opponent_left' | 'timeout' | 'canceled';

/* Client -> Server */
export type ClientMessage =
    | { type: 'queue' }
    | { type: 'leave_queue' }
    | { type: 'ready' }                      // map built, waiting for the countdown
    | ({ type: 'pos' } & PositionUpdate)
    | { type: 'finish' };                    // I crossed the finish line (the server measures the time itself)

/* Server -> Client */
export type ServerMessage =
    | { type: 'queued' }
    | { type: 'match_found'; matchId: number; seed: number; opponent: OpponentInfo }
    | { type: 'countdown'; ms: number }      // both players ready: GO in `ms` milliseconds
    | ({ type: 'opponent_pos' } & PositionUpdate)
    | {
        type: 'end';
        reason: EndReason;
        winnerId: number | null;
        youWon: boolean;
        timeMs: number | null;               // winner's time, measured by the server
        saved: boolean;                      // false if the database write failed
        xpGained: number;
        moneyGained: number;
        newAchievements: AchievementUnlocked[];
    }
    | { type: 'error'; message: string };
