import Fastify, { FastifyInstance } from "fastify";
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import { mkdir } from "node:fs/promises";
import { registerDb } from "./plugins/db";
import { registerUploads, UPLOAD_DIR } from "./plugins/uploads";
import { registerAuth } from "./plugins/auth";
import authRoutes from "./routes/auth";
import playersRoutes from "./routes/players";
import shopRoutes from "./routes/shop";
import achievementsRoutes from "./routes/achievements";
import matchesRoutes from "./routes/matches";
import chatRoutes from "./routes/chat";
import leaderboardRoutes from "./routes/leaderboard";
import onlineRoutes from "./routes/online";
import { registerMetrics } from "./metrics";

// Initiate a Fastify instance
const app: FastifyInstance = Fastify({
    logger: true,
    // Exactly one proxy (nginx) in front: trust only the first hop, so req.ip
    // becomes the address nginx appended to X-Forwarded-For (the real client).
    // Same as trustProxy: 1, which works at runtime but isn't in Fastify's types.
    trustProxy: (_address: string, hop: number) => hop < 1,
});

// Rate limiting first, so it applies to every route registered after it
app.register(rateLimit, {
    max: 600,
    timeWindow: '1 minute'
});

// Plugins (database, avatar uploads + static files, login sessions)
registerDb(app);
registerUploads(app);
registerAuth(app);
registerMetrics(app);

// WebSocket support for the online races. maxPayload: our messages are < 200 bytes,
// anything bigger is refused by the library before it reaches the handlers
app.register(websocket, { options: { maxPayload: 2048 } });

// Routes, all served under /api
app.register(authRoutes, { prefix: '/api' });
app.register(playersRoutes, { prefix: '/api' });
app.register(shopRoutes, { prefix: '/api' });
app.register(achievementsRoutes, { prefix: '/api' });
app.register(matchesRoutes, { prefix: '/api' });
app.register(chatRoutes, { prefix: '/api' });
app.register(leaderboardRoutes, { prefix: '/api' });
app.register(onlineRoutes, { prefix: '/api' });

app.register(async function (fastify) {
    fastify.get('/ws', { websocket: true }, (socket) => {
        socket.send(JSON.stringify({ type: 'hello', message: 'WS connecté !' }));

        socket.on('message', (raw) => {
            socket.send(`echo: ${raw.toString()}`);
        });
    });
});

// Start the server once all routes are declared
const start = async () => {
    try {
        // Make sure the avatar upload folder exists before accepting uploads
        await app.ready();
        await app.pg.query(
            `CREATE TABLE IF NOT EXISTS chat_messages (
                id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                sender_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
                recipient_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
                body VARCHAR(2000) NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
                sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                CHECK (sender_id <> recipient_id)
            )`
        );
        await app.pg.query(
            `CREATE INDEX IF NOT EXISTS chat_messages_pair_order
             ON chat_messages (LEAST(sender_id, recipient_id), GREATEST(sender_id, recipient_id), id)`
        );
        await mkdir(UPLOAD_DIR, { recursive: true });

        // 0.0.0.0 = listen on all interfaces, required to be reachable from outside the container
        await app.listen({ port: 3000, host: '0.0.0.0' });
        
    } catch (err) {
        app.log.error(err);
        process.exit(1);
    }
};

start();
