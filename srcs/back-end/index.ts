import Fastify, { FastifyInstance } from "fastify";
import { mkdir } from "node:fs/promises";
import { registerDb } from "./plugins/db";
import { registerUploads, UPLOAD_DIR } from "./plugins/uploads";
import { registerAuth } from "./plugins/auth";
import authRoutes from "./routes/auth";
import playersRoutes from "./routes/players";
import shopRoutes from "./routes/shop";
import achievementsRoutes from "./routes/achievements";
import matchesRoutes from "./routes/matches";

// Initiate a Fastify instance
const app: FastifyInstance = Fastify({
    logger: true,
});

// Plugins (database, avatar uploads + static files, login sessions)
registerDb(app);
registerUploads(app);
registerAuth(app);

// Routes, all served under /api
app.register(authRoutes, { prefix: '/api' });
app.register(playersRoutes, { prefix: '/api' });
app.register(shopRoutes, { prefix: '/api' });
app.register(achievementsRoutes, { prefix: '/api' });
app.register(matchesRoutes, { prefix: '/api' });

// Start the server once all routes are declared
const start = async () => {
    try {
        // Make sure the avatar upload folder exists before accepting uploads
        await mkdir(UPLOAD_DIR, { recursive: true });
        // 0.0.0.0 = listen on all interfaces, required to be reachable from outside the container
        await app.listen({ port: 3000, host: '0.0.0.0' });
    } catch (err) {
        app.log.error(err);
        process.exit(1);
    }
};

start();