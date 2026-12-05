import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import fastifyCookie from "@fastify/cookie";
import { SESSION_COOKIE, hashToken } from "../utils/auth";

declare module 'fastify' {
    interface FastifyRequest {
        // Id of the logged-in player, set by the auth hook (null on public routes)
        playerId: number | null;
    }
    interface FastifyContextConfig {
        // Routes with config: { public: true } can be called without being logged in
        public?: boolean;
    }
}

// Registered directly on the root instance (not wrapped in a plugin)
// so the hook below runs for every route of every route module
export const registerAuth = (app: FastifyInstance) => {
    app.register(fastifyCookie);
    app.decorateRequest('playerId', null);

    // Secure by default: every /api route needs a valid session,
    // unless it is explicitly marked public (login, register)
    // Routes outside /api (avatar files) and unknown urls (404) are not checked
    app.addHook('onRequest', async (req, reply) => {
        if (!req.routeOptions.url?.startsWith('/api/') || req.routeOptions.config.public)
            return;

        const token = req.cookies[SESSION_COOKIE];
        if (token) {
            const { rows: [session] } = await app.pg.query(
                'SELECT player_id FROM sessions WHERE token_hash = $1 AND expires_at > now()',
                [hashToken(token)]
            );
            if (session) {
                req.playerId = session.player_id;
                return;
            }
        }
        return reply.code(401).send({ statusCode: 401, error: 'Unauthorized', message: 'Not logged in' });
    });
};

// For routes acting on a player :id: only the logged-in player can change their own data
// Sends a 403 and returns false otherwise, the route then has to stop
export const isSelf = (req: FastifyRequest, reply: FastifyReply, id: number): boolean => {
    if (req.playerId === id)
        return true;
    reply.code(403).send({ statusCode: 403, error: 'Forbidden', message: 'You can only change your own data' });
    return false;
};
