import { FastifyPluginAsync, FastifyReply } from "fastify";
import { credentialsSchema, registerSchema } from "../schemas/auth";
import {
    SESSION_COOKIE, SESSION_COOKIE_OPTIONS,
    hashPassword, verifyPassword, verifyDummyPassword,
    newSessionToken, hashToken, sessionExpiry,
} from "../utils/auth";

type Credentials = { Body: { username: string, password: string } };
type Registration = { Body: { username: string, email: string, password: string } };
// The pool (app.pg) or a transaction client: anything that can run a query
type Queryable = { query: (text: string, values?: unknown[]) => Promise<unknown> };

const PLAYER_COLUMNS = 'id, username, email, level, xp, money, wins, losses, winrate, avatar_path';

// Register, login, logout and current player
const authRoutes: FastifyPluginAsync = async (app) => {
    // Create a session for the player and give its token to the browser in the cookie
    // Only the hash of the token is stored
    const startSession = async (db: Queryable, reply: FastifyReply, playerId: number) => {
        const token = newSessionToken();
        await db.query(
            'INSERT INTO sessions (token_hash, player_id, expires_at) VALUES ($1, $2, $3)',
            [hashToken(token), playerId, sessionExpiry()]
        );
        reply.setCookie(SESSION_COOKIE, token, SESSION_COOKIE_OPTIONS);
    };

    // POST create an account and log in
    // The player, their credentials and their session are created in one transaction:
    // if any step fails, nothing is kept
    app.post<Registration>('/auth/register', { schema: registerSchema, config: { public: true } }, async (req, reply) => {
        const passwordHash = await hashPassword(req.body.password);
        try {
            const player = await app.pg.transact(async (client) => {
                const { rows: [player] } = await client.query(
                    `INSERT INTO players (username, email) VALUES ($1, $2) RETURNING ${PLAYER_COLUMNS}`,
                    [req.body.username, req.body.email]
                );
                await client.query(
                    'INSERT INTO player_credentials (player_id, password_hash) VALUES ($1, $2)',
                    [player.id, passwordHash]
                );
                await client.query(
                    'INSERT INTO players_items (player_id, item_id) VALUES ($1, 1)',
                    [player.id]
                );
                await client.query(
                    'UPDATE players SET equipped_skin_id = 1 WHERE id = $1',
                    [player.id]
                );
                await startSession(client, reply, player.id);
                return player;
            });
            return reply.code(201).send(player);
        } catch (err: any) {
            if (err.code === '23505')
                return reply.code(409).send({ statusCode: 409, error: 'Conflict', message: 'Username or email is already taken' });
            throw err;
        }
    });

    // POST log in with username and password
    // A wrong username and a wrong password get the same answer,
    // so the response doesn't tell which usernames exist
    app.post<Credentials>('/auth/login', { schema: credentialsSchema, config: { public: true } }, async (req, reply) => {
        const { rows: [account] } = await app.pg.query(
            `SELECT p.id, c.password_hash FROM players p
             JOIN player_credentials c ON c.player_id = p.id
             WHERE p.username = $1`,
            [req.body.username]
        );
        const valid = account
            ? await verifyPassword(req.body.password, account.password_hash)
            : await verifyDummyPassword(req.body.password);
        if (!valid)
            return reply.code(401).send({ statusCode: 401, error: 'Unauthorized', message: 'Invalid username or password' });

        // Clean up this player's old sessions while we're here
        await app.pg.query('DELETE FROM sessions WHERE player_id = $1 AND expires_at <= now()', [account.id]);
        await startSession(app.pg, reply, account.id);

        const { rows: [player] } = await app.pg.query(
            `SELECT ${PLAYER_COLUMNS} FROM players WHERE id = $1`, [account.id]);
        return player;
    });

    // POST log out: the session is deleted on the server, not only in the browser
    app.post('/auth/logout', async (req, reply) => {
        const token = req.cookies[SESSION_COOKIE];
        if (token)
            await app.pg.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
        reply.clearCookie(SESSION_COOKIE, { path: SESSION_COOKIE_OPTIONS.path });
        return reply.code(204).send();
    });

    // GET the logged-in player, used by the front-end to restore the session after a reload
    app.get('/auth/me', async (req, reply) => {
        const { rows: [player] } = await app.pg.query(
            `SELECT ${PLAYER_COLUMNS} FROM players WHERE id = $1`, [req.playerId]);
        if (!player)
            return reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Player not found' });
        return player;
    });
};

export default authRoutes;
