import type { PoolClient } from "pg";

// Rewards given to each player when a match is FINISHED
export const MATCH_REWARDS = {
    win:  { xp: 100, money: 100 },
    loss: { xp: 75,  money: 75 },
};

export type MatchPlayerResult = { id: number, is_winner: boolean, left?: boolean, finish_time_ms?: number };
export type MatchEndStatus = 'FINISHED' | 'ABANDONED' | 'CANCELED';

export type AchievementRow = {
    id: number; name: string; unlock_condition: string; stat: string; threshold: number; acquired_at: string;
};

export type MatchPlayerOutcome = {
    id: number; xp: number; level: number; nextlevelXP: number; money: number; wins: number; losses: number; winrate: number;
    is_winner: boolean; xp_gained: number; money_gained: number; new_achievements: AchievementRow[];
};

// Closes a match and updates the players stats. MUST be called inside app.pg.transact().
// - FINISHED:  match closed, players added to player_history, xp/money rewards given
// - ABANDONED: match closed, players added to player_history, no rewards, a loss for the player(s) with left: true
// - CANCELED:  match closed, nothing recorded for the players
// Only a STARTED match can be closed, so a retried request can't give rewards twice.
//
// source = 'client' : the PATCH /match_history/:id route (solo games). ONLINE matches are refused (403):
//                     their result is decided by the server, a client must not be able to close them.
// source = 'server' : the online game server.
// finishedAt = null  : use the database clock (avoids a CHECK finished_at >= started_at failure on clock skew)
//
// Errors are thrown as { statusCode, message } so the route can map them to HTTP codes.
export async function closeMatch(
    client: PoolClient,
    matchId: number,
    finishedAt: string | null,
    status: MatchEndStatus,
    players: MatchPlayerResult[],
    source: 'client' | 'server'
) {
    const { rows: [match] } = await client.query(
        `UPDATE match_history SET finished_at = COALESCE($1::timestamptz, now()), status = $2
         WHERE id = $3 AND status = 'STARTED' AND ($4 OR gamemode::text <> 'ONLINE')
         RETURNING id, gamemode, status, started_at, finished_at`,
        [finishedAt, status, matchId, source === 'server']
    );
    if (!match) {
        const { rows: [existing] } = await client.query(
            'SELECT gamemode::text AS gamemode FROM match_history WHERE id = $1', [matchId]);
        if (!existing)
            throw { statusCode: 404, message: 'Match not found' };
        if (source === 'client' && existing.gamemode === 'ONLINE')
            throw { statusCode: 403, message: 'Online matches are recorded by the server' };
        throw { statusCode: 409, message: 'Match already ended' };
    }

    const results: MatchPlayerOutcome[] = [];
    for (const p of players) {
        await client.query(
            'INSERT INTO player_history (player_id, match_id, is_winner, finish_time_ms) VALUES ($1, $2, $3, $4)',
            [p.id, match.id, p.is_winner, p.finish_time_ms ?? null]
        );
        const finished = status === 'FINISHED';
        const reward = finished && !p.left ? (p.is_winner ? MATCH_REWARDS.win : MATCH_REWARDS.loss) : { xp: 0, money: 0 };        // FINISHED: winners get a win, the others a loss
        // ABANDONED: the player(s) who left get a loss, the ones who stayed get nothing
        const win = finished && p.is_winner ? 1 : 0;
        const loss = (finished && !p.is_winner) || (status === 'ABANDONED' && p.left === true) ? 1 : 0;
        // The right side of SET reads the old row values, so the new totals are recomputed for winrate
        // GREATEST(..., 1) avoids a division by zero when the player has no games yet (winrate stays 0)
        // Level up: when the new xp reaches nextlevelXP, the extra xp is kept and the next level costs 1.5x more
        // (one level per match at most: the rewards must stay <= the starting nextlevelXP)
        const { rows: [player] } = await client.query(
            `UPDATE players SET
                xp = CASE WHEN xp + $1 >= nextlevelXP THEN xp + $1 - nextlevelXP ELSE xp + $1 END,
                level = CASE WHEN xp + $1 >= nextlevelXP THEN level + 1 ELSE level END,
                nextlevelXP = CASE WHEN xp + $1 >= nextlevelXP THEN nextlevelXP * 1.5 ELSE nextlevelXP END,
                money = money + $2,
                wins = wins + $3,
                losses = losses + $4,
                winrate = (wins + $3)::float8 / GREATEST(wins + losses + $3 + $4, 1)
             WHERE id = $5
             RETURNING id, xp, level, nextlevelXP AS "nextlevelXP", money, wins, losses, winrate`,
            [reward.xp, reward.money, win, loss, p.id]
        );
        // Unlock every achievement whose stat is now >= threshold
        // The CASE maps the achievement's stat name to the matching player column
        // ON CONFLICT DO NOTHING skips achievements the player already has,
        // so RETURNING (and new_achievements) only holds the ones unlocked by this match
        const { rows: newAchievements } = await client.query(
            `WITH unlocked AS (
                INSERT INTO players_achievements (player_id, achievement_id)
                SELECT p.id, a.id FROM players p
                JOIN achievements a ON CASE a.stat
                    WHEN 'wins'         THEN p.wins
                    WHEN 'losses'       THEN p.losses
                    WHEN 'games_played' THEN p.wins + p.losses
                    WHEN 'xp'           THEN p.xp
                    WHEN 'level'        THEN p.level
                    WHEN 'money'        THEN p.money
                END >= a.threshold
                WHERE p.id = $1
                ON CONFLICT DO NOTHING
                RETURNING achievement_id, acquired_at
             )
             SELECT a.id, a.name, a.unlock_condition, a.stat, a.threshold, u.acquired_at
             FROM unlocked u JOIN achievements a ON a.id = u.achievement_id`,
            [p.id]
        );
        results.push({
            ...player, is_winner: p.is_winner, xp_gained: reward.xp, money_gained: reward.money,
            new_achievements: newAchievements,
        });
    }
    return { ...match, players: results };
}
