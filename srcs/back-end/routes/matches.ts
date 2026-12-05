import { FastifyPluginAsync } from "fastify";
import { playerParamsSchema } from "../schemas/common";
import { addMatchHistorySchema, updateMatchSchema } from "../schemas/matches";

// Rewards given to each player when a match is FINISHED
const MATCH_REWARDS = {
    win:  { xp: 100, money: 50 },
    loss: { xp: 25,  money: 10 },
};

type MatchPlayerResult = { id: number, is_winner: boolean, left?: boolean };
type MatchEndStatus = 'FINISHED' | 'ABANDONED' | 'CANCELED';

// Matches and match history
const matchesRoutes: FastifyPluginAsync = async (app) => {
    // GET all the matches played
    app.get('/matches', async (req, reply) => {
        const { rows } = await app.pg.query('SELECT * FROM match_history');
        return (rows);
    });

    // GET player history matches
    // A player with no matches gets 200 with [] (not an error)
    app.get<{ Params: { id: number } }>('/players/:id/matches', { schema: playerParamsSchema }, async (req, reply) => {

        const player = await app.pg.query('SELECT 1 FROM players WHERE id = $1', [req.params.id]);
        if (player.rows.length === 0) {
            return (reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Player not found' }));
        }

        const { rows } = await app.pg.query(
            `SELECT match_id, is_winner, gamemode, status, started_at, finished_at FROM player_history
             JOIN match_history ON id = match_id WHERE player_id = $1
             ORDER BY finished_at DESC`,
            [req.params.id]
        );

        return (rows);
    });

    // POST add new match to history
    app.post<{ Body: { gamemode: string } }>( '/match_history' , { schema: addMatchHistorySchema }, async (req, reply) => {
        try {
            const { rows } = await app.pg.query(
            `INSERT INTO match_history (gamemode) VALUES ($1)
             RETURNING id, gamemode, status, started_at, finished_at`,
             [req.body.gamemode]
        );
        return (reply.code(201).send(rows[0]));
        } catch (err) {
            req.log.error(err);
            return reply.code(500).send({ statusCode: 500, error: 'Internal Server Error', message: 'Could not create match' });
        }
    });

    // PATCH close a match and update the players stats, all in one transaction
    // - FINISHED:  match closed, players added to player_history, xp/money rewards given
    // - ABANDONED: match closed, players added to player_history, no rewards, a loss for the player(s) with left: true
    // - CANCELED:  match closed, nothing recorded for the players
    // Only a STARTED match can be closed, so a retried request can't give rewards twice
    // For FINISHED and ABANDONED, each player's achievements are checked and unlocked in the same transaction
    app.patch<{ Params: { id: number }, Body: { finished_at: string, status: MatchEndStatus, players?: MatchPlayerResult[] } }>(
        '/match_history/:id', { schema: updateMatchSchema }, async (req, reply) => {
        const { finished_at, status, players = [] } = req.body;
        // A player can only record their own result: the game is solo for now,
        // a multiplayer mode would have the server report the results itself
        if (players.some((p) => p.id !== req.playerId))
            return reply.code(403).send({ statusCode: 403, error: 'Forbidden', message: 'You can only record your own result' });
        try {
            const result = await app.pg.transact(async (client) => {
                const { rows: [match] } = await client.query(
                    `UPDATE match_history SET finished_at = $1, status = $2
                     WHERE id = $3 AND status = 'STARTED'
                     RETURNING id, gamemode, status, started_at, finished_at`,
                    [finished_at, status, req.params.id]
                );
                if (!match) {
                    const exists = await client.query('SELECT 1 FROM match_history WHERE id = $1', [req.params.id]);
                    if (exists.rowCount === 0)
                        throw { statusCode: 404, message: 'Match not found' };
                    throw { statusCode: 409, message: 'Match already ended' };
                }

                const results = [];
                for (const p of players) {
                    await client.query(
                        'INSERT INTO player_history (player_id, match_id, is_winner) VALUES ($1, $2, $3)',
                        [p.id, match.id, p.is_winner]
                    );
                    const finished = status === 'FINISHED';
                    const reward = finished ? (p.is_winner ? MATCH_REWARDS.win : MATCH_REWARDS.loss) : { xp: 0, money: 0 };
                    // FINISHED: winners get a win, the others a loss
                    // ABANDONED: the player(s) who left get a loss, the ones who stayed get nothing
                    const win = finished && p.is_winner ? 1 : 0;
                    const loss = (finished && !p.is_winner) || (status === 'ABANDONED' && p.left === true) ? 1 : 0;
                    // The right side of SET reads the old row values, so the new totals are recomputed for winrate
                    // GREATEST(..., 1) avoids a division by zero when the player has no games yet (winrate stays 0)
                    const { rows: [player] } = await client.query(
                        `UPDATE players SET
                            xp = xp + $1,
                            money = money + $2,
                            wins = wins + $3,
                            losses = losses + $4,
                            winrate = (wins + $3)::float8 / GREATEST(wins + losses + $3 + $4, 1)
                         WHERE id = $5
                         RETURNING id, xp, money, wins, losses, winrate`,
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
            });
            return (result);
        } catch (err: any) {
            if (err.statusCode === 404)
                return (reply.code(404).send({ statusCode: 404, error: 'Not Found', message: err.message }));
            if (err.statusCode === 409)
                return (reply.code(409).send({ statusCode: 409, error: 'Conflict', message: err.message }));
            if (err.code === '23503') // FK violation on player_history.player_id
                return (reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Player not found' }));
            if (err.code === '23505') // PK violation on player_history
                return (reply.code(400).send({ statusCode: 400, error: 'Bad Request', message: 'Duplicate player in match' }));
            if (err.code === '23514') // CHECK (finished_at >= started_at)
                return (reply.code(400).send({ statusCode: 400, error: 'Bad Request', message: 'finished_at must be after started_at' }));
            req.log.error(err);
            return (reply.code(500).send({ statusCode: 500, error: 'Internal Server Error', message: 'Could not update match' }));
        }
    });
};

export default matchesRoutes;
