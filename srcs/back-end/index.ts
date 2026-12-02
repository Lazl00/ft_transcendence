import Fastify, { FastifyInstance } from "fastify";
import { mkdir } from "node:fs/promises";
import { registerDb } from "./plugins/db";
import { registerUploads, UPLOAD_DIR } from "./plugins/uploads";
import playersRoutes from "./routes/players";
import shopRoutes from "./routes/shop";
import achievementsRoutes from "./routes/achievements";
import matchesRoutes from "./routes/matches";

// Initiate a Fastify instance
const app: FastifyInstance = Fastify({
    logger: true,
});

// The string used to connect to our PostgreSQL database
const connectionString = `postgres://${process.env.DB_USER}:${process.env.DB_PASSWORD}@database:5432/${process.env.DB_NAME}`;

// Register the module
app.register(fastifyPostgres, {
    connectionString: connectionString,
});

// Avatars: defaults ship with the image, uploads live in a docker volume
// Files in AVATAR_DIR are served at /avatars/..., the same path stored in players.avatar_path
const AVATAR_DIR = path.join(process.cwd(), 'avatars');
const UPLOAD_DIR = path.join(AVATAR_DIR, 'uploads');
const UPLOAD_URL_PREFIX = '/avatars/uploads/';
const AVATAR_MAX_SIZE = 2 * 1024 * 1024; // 2 MB

// Multipart is only used for avatar uploads: 1 file, 2 MB max
app.register(fastifyMultipart, {
    limits: { fileSize: AVATAR_MAX_SIZE, files: 1 },
});

app.register(fastifyStatic, {
    root: AVATAR_DIR,
    prefix: '/avatars/',
});

// Detect the image type from the file's first bytes (the client's mimetype can be faked)
// Returns the file extension to use, or null if it's not a PNG, JPEG or WEBP
const detectImageExt = (buf: Buffer): string | null => {
    if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])))
        return 'png';
    if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF)
        return 'jpg';
    if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
        return 'webp';
    return null;
};

// Shared schema for routes with a player :id in the URL
// Rejects non-integer ids and ids outside the Postgres INT range with a 400
const playerParamsSchema = {
    params: {
        type: 'object',
        properties:
            { id: { type: 'integer', minimum: 1, maximum: 2147483647 } },
        required: ['id'],
        additionalProperties: false,
    },
};

// Shared schema for player creation
const createPlayerSchema = {
    body: {
        type: 'object',
        properties: {
            username: {type: 'string', minLength: 1, maxLength: 32}},
        required: ['username'],
        additionalProperties: false,
    }
};

// Schema to update a player profile
// avatar_path is not here on purpose: it's only set by PUT /api/players/:id/avatar
const updatePlayerProfileSchema = {
    params: {
        type: 'object',
        properties: {
            id: {type: 'integer', minimum: 1, maximum: 2147483647},
        },
        required: ['id'],
        additionalProperties: false,
    },
    body: {
        type: 'object',
        properties: {
            username: {type: 'string', minLength: 1, maxLength: 32},
        },
        required: ['username'],
        additionalProperties: false,
    }
};

// Schema for achievements creation
const createAchievementsSchema = {
    body: {
        type: 'object',
        properties: {
            name: {type: 'string', minLength: 1, maxLength: 64},
            unlock_condition: {type: 'string', minLength: 1, maxLength: 255},
        },
        required: ['name', 'unlock_condition'],
        additionalProperties: false,
    }
};

// Schema for unlocking an achievement for a player
// Player id in the URL, achievement id in the body, both within the Postgres INT range
const unlockPlayerAchievementSchema = {
    params: {
        type: 'object',
        properties: {
            playerID: {type: 'integer', minimum: 1, maximum: 2147483647},
        },
        required: ['playerID'],
        additionalProperties: false,
    },
    body: {
        type: 'object',
        properties: {
            achievementID: {type: 'integer', minimum: 1, maximum: 2147483647},
        },
        required: ['achievementID'],
        additionalProperties: false,
    }
};

// Schema to add a match to history
const addMatchHistorySchema = {
    body: {
        type: 'object',
        properties: {
            gamemode: {type: 'string', enum: ['CLASSIC']},
        },
        required: ['gamemode'],
        additionalProperties: false,
    }
};

// Schema for shop item creation
const createShopItem = {
    body: {
        type: 'object',
        properties: {
            name: {type: 'string', minLength: 1, maxLength: 64},
            type: {type: 'string', enum: ['SKIN', 'ANIMATION', 'EMOTE', 'BANNER']},
            price: {type: 'integer', minimum: 0, maximum: 999999},
            asset_path: {type: 'string', minLength: 1, maxLength: 255},
        },
        required: ['name', 'type', 'price', 'asset_path'],
        additionalProperties: false,
    }
};

// Schema for a player buying a shop item
// Player id in the URL, item id in the body, both within the Postgres INT range
const buyItemSchema = {
    params: {
        type: 'object',
        properties: {
            id: {type: 'integer', minimum: 1, maximum: 2147483647},
        },
        required: ['id'],
        additionalProperties: false,
    },
    body: {
        type: 'object',
        properties: {
            itemID: {type: 'integer', minimum: 1, maximum: 2147483647},
        },
        required: ['itemID'],
        additionalProperties: false,
    }
};

// Rewards given to each player when a match is FINISHED
const MATCH_REWARDS = {
    win:  { xp: 100, money: 50 },
    loss: { xp: 25,  money: 10 },
};

// Schema for closing a match (match info + players results)
// players is required for FINISHED and ABANDONED, and not allowed for CANCELED
const updateMatchSchema = {
    params: {
        type: 'object',
        properties: {
            id: {type: 'integer', minimum: 1, maximum: 2147483647},
        },
        required: ['id'],
        additionalProperties: false,
    },
    body: {
        type: 'object',
        properties: {
            finished_at: {type: 'string', format: 'date-time'},
            status: {type: 'string', enum: ['FINISHED', 'ABANDONED', 'CANCELED']},
            players: {
                type: 'array',
                minItems: 2,
                maxItems: 4,
                items: {
                    type: 'object',
                    properties: {
                        id: {type: 'integer', minimum: 1, maximum: 2147483647},
                        is_winner: {type: 'boolean'},
                    },
                    required: ['id', 'is_winner'],
                    additionalProperties: false,
                },
            },
        },
        required: ['finished_at', 'status'],
        additionalProperties: false,
        if: { properties: { status: { const: 'CANCELED' } } },
        then: { not: { required: ['players'] } },
        else: { required: ['players'] },
    }
}

// Schema for recording a completed player's match result
const recordPlayerMatchSchema = {
    params: playerParamsSchema.params,
    body: {
        type: 'object',
        properties: {
            gamemode: {type: 'string', enum: ['CLASSIC']},
            duration_ms: {type: 'integer', minimum: 0, maximum: 2147483647},
            is_winner: {type: 'boolean'},
        },
        required: ['gamemode', 'duration_ms', 'is_winner'],
        additionalProperties: false,
    },
};

// GET all players profiles
app.get('/api/players', async (req, reply) => {
    const { rows } = await app.pg.query(
        'SELECT p.id, p.username, p.level, p.xp, p.money, p.avatar_path FROM players p ORDER BY p.id ASC');
    return (rows);
});

// POST new player
app.post<{ Body: { username: string } }>(
'/api/players', { schema: createPlayerSchema }, async (req, reply) => {
    try {
        const { rows } = await app.pg.query(
            `INSERT INTO players (username) VALUES ($1)
             RETURNING id, username, level, xp, money, avatar_path`,
            [req.body.username]
        );
        return reply.code(201).send(rows[0]);
    } catch (err: any) {
        if (err.code === '23505')
            return reply.code(409).send({ statusCode: 409, error: 'Conflict', message: 'Username already taken' });
        throw err;
    }
});

// GET single player profile
app.get<{ Params: { id: number } }>('/api/players/:id', { schema: playerParamsSchema }, async (req, reply) => {
    const { rows } = await app.pg.query(
        'SELECT id, username, level, xp, money, avatar_path FROM players WHERE id = $1',
        [req.params.id]
    );
    if (rows.length === 0) {
        return (reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Player not found' }));
    }
    return (rows[0]);
});

// PATCH update player profile
// Fields not sent in the body keep their current value
app.patch<{ Params: { id: number }, Body: { username?: string } }>(
    '/api/players/:id', { schema: updatePlayerProfileSchema }, async (req, reply) => {
    try {
        const { rows } = await app.pg.query(
            `UPDATE players SET username = COALESCE($1, username) WHERE id = $2
             RETURNING id, username, level, xp, money, avatar_path`,
            [req.body.username ?? null, req.params.id]
        );
        if (rows.length === 0)
            return (reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Player not found' }));
        return (rows[0]);
    } catch (err: any) {
        if (err.code === '23505')
            return (reply.code(409).send({ statusCode: 409, error: 'Conflict', message: 'Username already taken' }));
        throw err;
    }
});

// PUT upload a new player avatar (multipart/form-data, one image file)
// The file type is checked on its content, the filename is generated by the server
// and the old uploaded avatar is deleted (default avatars are never deleted)
app.put<{ Params: { id: number } }>('/api/players/:id/avatar', { schema: playerParamsSchema }, async (req, reply) => {
    let buf: Buffer;
    try {
        const data = await req.file();
        if (!data)
            return (reply.code(400).send({ statusCode: 400, error: 'Bad Request', message: 'No file uploaded' }));
        buf = await data.toBuffer();
    } catch (err: any) {
        if (err.code === 'FST_REQ_FILE_TOO_LARGE')
            return (reply.code(413).send({ statusCode: 413, error: 'Payload Too Large', message: 'Avatar must be 2 MB or less' }));
        throw err;
    }

    const ext = detectImageExt(buf);
    if (!ext)
        return (reply.code(415).send({ statusCode: 415, error: 'Unsupported Media Type', message: 'Avatar must be a PNG, JPEG or WEBP image' }));

    const filename = `${req.params.id}-${randomUUID()}.${ext}`;
    const filePath = path.join(UPLOAD_DIR, filename);
    await writeFile(filePath, buf);

    try {
        const { player, oldPath } = await app.pg.transact(async (client) => {
            const { rows: [old] } = await client.query(
                'SELECT avatar_path FROM players WHERE id = $1 FOR UPDATE', [req.params.id]);
            if (!old) throw { statusCode: 404, message: 'Player not found' };

            const { rows: [player] } = await client.query(
                `UPDATE players SET avatar_path = $1 WHERE id = $2
                 RETURNING id, username, level, xp, money, avatar_path`,
                [UPLOAD_URL_PREFIX + filename, req.params.id]
            );
            return { player, oldPath: old.avatar_path as string };
        });

        if (oldPath.startsWith(UPLOAD_URL_PREFIX)) {
            await unlink(path.join(UPLOAD_DIR, path.basename(oldPath))).catch((err) => {
                if (err.code !== 'ENOENT') req.log.warn(err, 'Could not delete old avatar');
            });
        }
        return (player);
    } catch (err: any) {
        // The player wasn't updated, don't keep the new file
        await unlink(filePath).catch(() => {});
        if (err.statusCode === 404)
            return (reply.code(404).send({ statusCode: 404, error: 'Not Found', message: err.message }));
        req.log.error(err);
        return (reply.code(500).send({ statusCode: 500, error: 'Internal Server Error', message: 'Could not update avatar' }));
    }
});

// Routes, all served under /api
app.register(playersRoutes, { prefix: '/api' });
app.register(shopRoutes, { prefix: '/api' });
app.register(achievementsRoutes, { prefix: '/api' });
app.register(matchesRoutes, { prefix: '/api' });

// Start the server once all routes are declared
const start = async () => {
    try {
        // Make sure the avatar upload folder exists before accepting uploads
        await mkdir(UPLOAD_DIR, { recursive: true });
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