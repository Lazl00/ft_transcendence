import { FastifyPluginAsync } from "fastify";
import { playerParamsSchema } from "../schemas/common";
import { addMatchHistorySchema, updateMatchSchema } from "../schemas/matches";
import { closeMatch, MatchEndStatus, MatchPlayerResult } from "../services/matchResults";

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
            `SELECT ph.match_id, ph.is_winner, ph.finish_time_ms, mh.gamemode,
                    mh.status, mh.started_at, mh.finished_at,
                    COALESCE((
                        SELECT json_agg(json_build_object('id', opponent.id, 'username', opponent.username)
                                        ORDER BY opponent.username)
                        FROM player_history opponent_history
                        JOIN players opponent ON opponent.id = opponent_history.player_id
                        WHERE opponent_history.match_id = ph.match_id
                          AND opponent_history.player_id <> ph.player_id
                    ), '[]'::json) AS opponents
             FROM player_history ph
             JOIN match_history mh ON mh.id = ph.match_id
             WHERE ph.player_id = $1
             ORDER BY mh.finished_at DESC`,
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

    // PATCH close a SOLO match and update the player stats, all in one transaction
    // (the logic lives in services/matchResults.ts, shared with the online game server)
    // ONLINE matches can't be closed from here: the server decides their result (403)
    app.patch<{ Params: { id: number }, Body: { finished_at: string, status: MatchEndStatus, players?: MatchPlayerResult[] } }>(
        '/match_history/:id', { schema: updateMatchSchema }, async (req, reply) => {
        const { finished_at, status, players = [] } = req.body;
        // A player can only record their own result in solo
        if (players.some((p) => p.id !== req.playerId))
            return reply.code(403).send({ statusCode: 403, error: 'Forbidden', message: 'You can only record your own result' });
        try {
            const result = await app.pg.transact((client) =>
                closeMatch(client, req.params.id, finished_at, status, players, 'client'));
            return (result);
        } catch (err: any) {
            if (err.statusCode === 403)
                return (reply.code(403).send({ statusCode: 403, error: 'Forbidden', message: err.message }));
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
