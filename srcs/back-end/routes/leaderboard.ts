import { FastifyPluginAsync } from "fastify";
import { leaderboardSchema } from "../schemas/leaderboard";

// Whitelisted ORDER BY clauses (the query string only picks a key, it never reaches the SQL)
const BOARDS = {
    wins:    { order: 'wins DESC, winrate DESC, id ASC',  where: 'TRUE' },
    // A 1-0 player would be 100%: only rank players with enough games
    winrate: { order: 'winrate DESC, wins DESC, id ASC',  where: 'wins + losses >= 5' },
    level:   { order: 'level DESC, xp DESC, id ASC',      where: 'TRUE' },
} as const;

// Leaderboard: GET /api/leaderboard?by=wins|winrate|level&limit=20
const leaderboardRoutes: FastifyPluginAsync = async (app) => {
    app.get<{ Querystring: { by: keyof typeof BOARDS, limit: number } }>(
        '/leaderboard', { schema: leaderboardSchema }, async (req) => {
        const { order, where } = BOARDS[req.query.by];
        const { rows } = await app.pg.query(
            `SELECT RANK() OVER (ORDER BY ${order})::int AS rank,
                    id, username, level, xp, wins, losses, winrate, avatar_path
             FROM players WHERE ${where}
             ORDER BY ${order} LIMIT $1`,
            [req.query.limit]
        );
        return rows;
    });
};

export default leaderboardRoutes;
