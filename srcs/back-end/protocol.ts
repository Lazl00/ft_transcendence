// WebSocket protocol between the game client and the server.
// KEEP THIS FILE IDENTICAL in backend/protocol.ts and frontend/online/protocol.ts.
 
export type Facing = 1 | -1;
 
// A match starts with 2 players; a 3rd one can still join during this window (ms)
// once two players have found each other. At MAX_PLAYERS the match starts immediately.
export const MAX_PLAYERS = 3;
export const THIRD_PLAYER_WAIT_MS = 8000;
 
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
// opponent_left : ALL the opponents disconnected (winnerId = you if the race had started, null if not)
// timeout       : nobody finished in time (match canceled)
// canceled      : the match never started (a player failed to load, ...)
export type EndReason = 'finished' | 'opponent_left' | 'timeout' | 'canceled';
 
/* Client -> Server */
export type ClientMessage =
    | { type: 'queue' }
    | { type: 'leave_queue' }                // also valid while waiting for a 3rd player
    | { type: 'ready' }                      // map built, waiting for the countdown
    | ({ type: 'pos' } & PositionUpdate)
    | { type: 'finish' };                    // I crossed the finish line (the server measures the time itself)
 
/* Server -> Client */
export type ServerMessage =
    | { type: 'queued' }                     // (back) in the queue, also sent if the pending group dissolved
    | { type: 'lobby'; opponents: OpponentInfo[]; waitMs: number }
                                             // 2 players found each other: the match starts in `waitMs`
                                             // ms, or earlier if a 3rd player joins
    | { type: 'match_found'; matchId: number; seed: number; opponents: OpponentInfo[] }   // 1 or 2 opponents
    | { type: 'countdown'; ms: number }      // all players ready: GO in `ms` milliseconds
    | ({ type: 'opponent_pos'; id: number } & PositionUpdate)
    | { type: 'opponent_disconnected'; id: number }   // one opponent left but the race goes on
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
 