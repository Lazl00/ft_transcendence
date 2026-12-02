import { FastifyPluginAsync } from "fastify";
import { playerParamsSchema } from "../schemas/common";
import { createAchievementsSchema, unlockPlayerAchievementSchema } from "../schemas/achievements";

// Achievements and player unlocked achievements
const achievementsRoutes: FastifyPluginAsync = async (app) => {
    // GET all the achievements
    app.get('/achievements', async (req, reply) => {
        const { rows } = await app.pg.query('SELECT * FROM achievements');
        return (rows);
    });

    // POST add new achievements
    app.post<{ Body: { name: string, unlock_condition: string } }>( '/achievements', { schema: createAchievementsSchema }, async (req, reply) => {
        try {
            const { rows } = await app.pg.query(
                `INSERT INTO achievements (name, unlock_condition)
                 VALUES ($1, $2)
                 RETURNING id, name, unlock_condition`,
                 [req.body.name, req.body.unlock_condition]
            );
            return reply.code(201).send(rows[0]);
        } catch (err: any) {
            if (err.code === '23505')
                return reply.code(409).send({ statusCode: 409, error: 'Conflict', message: 'Achievement name already used'});
            throw err;
        }
    }); 

    // POST unlock player achievement
    app.post<{ Params: { id: number }, Body: { achievementID: number } }>('/players/:id/achievements', { schema: unlockPlayerAchievementSchema }, async (req, reply) => {
        try {
            const { rows } = await app.pg.query(
                'INSERT INTO players_achievements (player_id, achievement_id) VALUES ($1, $2) RETURNING *',
                [req.params.id, req.body.achievementID]
            );
            return reply.code(201).send(rows[0]);
        } catch (err: any) {
            if (err.code === '23503') // foreign key violation: the player or achievement doesn't exist
                return reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Player or achievement not found' });
            if (err.code === '23505') // unique violation: the player already has this achievement
                return reply.code(409).send({ statusCode: 409, error: 'Conflict', message: 'Achievement already unlocked' });
            throw err;
        }
    });

    // GET player unlocked achievements
    app.get<{ Params: { id: number } }>('/players/:id/achievements', { schema: playerParamsSchema }, async (req, reply) => {

        const player = await app.pg.query('SELECT 1 FROM players WHERE id = $1', [req.params.id]);
        if (player.rows.length === 0) {
            return (reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Player not found' }));
        }

        const { rows } = await app.pg.query(
            `SELECT a.id, a.name, a.unlock_condition, pa.acquired_at FROM players_achievements pa
             JOIN achievements a ON a.id = pa.achievement_id WHERE pa.player_id = $1
             ORDER BY pa.acquired_at DESC`,
            [req.params.id]
        );

        return (rows);
    });
};

export default achievementsRoutes;
