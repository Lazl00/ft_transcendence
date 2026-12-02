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

// GET all items from the shop
app.get('/api/shop', async (req, reply) => {
    const { rows } = await app.pg.query('SELECT * FROM shop_items');
    return (rows);
});

// POST add new shop item
app.post<{ Body: { name: string, type: string, price: number, asset_path: string } }>( '/api/shop', { schema: createShopItem }, async (req, reply) => {
    try {
        const { rows } = await app.pg.query(
            `INSERT INTO shop_items (name, type, price, asset_path)
             VALUES ($1, $2, $3, $4)
             RETURNING id, name, type, price, asset_path`,
             [req.body.name, req.body.type, req.body.price, req.body.asset_path]
        )
        return reply.code(201).send(rows[0]);
    } catch (err: any) {
        if (err.code === '23505')
            return reply.code(409).send({ statusCode: 409, error: 'Conflict', message: 'Item name already used'});
        throw err;
    }
});

// POST player buy item from shop
app.post<{ Params: { id: number }, Body: { itemID: number } }>(
  '/api/players/:id/inventory', { schema: buyItemSchema }, async (req, reply) => {
    try {
        const item = await app.pg.transact(async (client) => {
            const { rows: [item] } = await client.query(
                'SELECT id, price FROM shop_items WHERE id = $1', [req.body.itemID]);
            if (!item) throw { statusCode: 404, error: '',  message: 'Item not found' };

            const upd = await client.query(
                'UPDATE players SET money = money - $1 WHERE id = $2 RETURNING money',
                [item.price, req.params.id]);
            if (upd.rowCount === 0) throw { statusCode: 404, error: '', message: 'Player not found' };

            await client.query(
                'INSERT INTO players_items (player_id, item_id) VALUES ($1, $2)',
                [req.params.id, item.id]);

            return { ...item, money_left: upd.rows[0].money };
        });
        return reply.code(201).send(item);
    } catch (err: any) {
        if (err.statusCode === 404)
            return reply.code(404).send({ statusCode: 404, error: 'Not Found', message: err.message });
        if (err.code === '23514') // CHECK (money >= 0)
            return reply.code(400).send({ statusCode: 400, error: 'Bad Request', message: 'Not enough money' });
        if (err.code === '23505') // PK violation
            return reply.code(409).send({ statusCode: 409, error: 'Conflict', message: 'Item already owned' });
        throw err;
    }
});

// GET user items/inventory
app.get<{ Params: { id: number } }>('/api/players/:id/inventory', { schema: playerParamsSchema }, async (req, reply) => {

    const player = await app.pg.query('SELECT 1 FROM players WHERE id = $1', [req.params.id]);
    if (player.rows.length === 0) {
        return (reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Player not found' }));
    }

    const { rows } = await app.pg.query(
        `SELECT si.id, si.name, si.type, si.price, si.asset_path, pi.acquired_at FROM players_items pi
        JOIN shop_items si ON si.id = pi.item_id WHERE pi.player_id = $1
        ORDER BY pi.acquired_at DESC`,
        [req.params.id]
    );

    return (rows);
});

// GET user friendlist (Friends, invite sent, invite received)
app.get<{ Params: { id: number } }>('/api/players/:id/friends', { schema: playerParamsSchema }, async (req, reply) => {

    const player = await app.pg.query('SELECT 1 FROM players WHERE id = $1', [req.params.id]);
    if (player.rows.length === 0) {
        return (reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Player not found' }));
    }

    const { rows } = await app.pg.query(
        `SELECT p.id, p.username, p.level, p.avatar_path, f.invite_status, (f.player1 = $1) AS sent_by_me FROM friendlist f
         JOIN players p ON p.id = CASE WHEN f.player1 = $1 THEN f.player2 ELSE f.player1 END
         WHERE (f.player1 = $1 OR f.player2 = $1)`,
        [req.params.id]
    );

    return (rows);
});

// GET all the achievements
app.get('/api/achievements', async (req, reply) => {
    const { rows } = await app.pg.query('SELECT * FROM achievements');
    return (rows);
});

// POST add new achievements
app.post<{ Body: { name: string, unlock_condition: string } }>( '/api/achievements', { schema: createAchievementsSchema }, async (req, reply) => {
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
app.post<{ Params: { playerID: number }, Body: { achievementID: number } }>('/api/players/:playerID/achievements', { schema: unlockPlayerAchievementSchema }, async (req, reply) => {
    try {
        const { rows } = await app.pg.query(
            'INSERT INTO players_achievements (player_id, achievement_id) VALUES ($1, $2) RETURNING *',
            [req.params.playerID, req.body.achievementID]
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
app.get<{ Params: { id: number } }>('/api/players/:id/achievements', { schema: playerParamsSchema }, async (req, reply) => {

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

// GET all the matches played
app.get('/api/matches', async (req, reply) => {
    const { rows } = await app.pg.query('SELECT * FROM match_history');
    return (rows);
});

// GET player history matches
// A player with no matches gets 200 with [] (not an error)
app.get<{ Params: { id: number } }>('/api/players/:id/matches', { schema: playerParamsSchema }, async (req, reply) => {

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

// POST a completed match and its player's result in one transaction
app.post<{
    Params: { id: number },
    Body: { gamemode: 'CLASSIC', duration_ms: number, is_winner: boolean }
}>('/api/players/:id/matches', { schema: recordPlayerMatchSchema }, async (req, reply) => {
    const result = await app.pg.transact(async (client) => {
        const player = await client.query('SELECT id FROM players WHERE id = $1', [req.params.id]);
        if (player.rows.length === 0) return null;

        const { rows: [match] } = await client.query(
            `INSERT INTO match_history (gamemode, status, started_at, finished_at)
             VALUES ($1, 'FINISHED', now() - ($2::double precision * interval '1 millisecond'), now())
             RETURNING id, gamemode, status, started_at, finished_at`,
            [req.body.gamemode, req.body.duration_ms]
        );
        await client.query(
            'INSERT INTO player_history (player_id, match_id, is_winner) VALUES ($1, $2, $3)',
            [req.params.id, match.id, req.body.is_winner]
        );
        await client.query(
            `UPDATE players SET xp = xp + $1, level = level + (xp + $1) / 1000, money = money + $2
             WHERE id = $3`,
            [req.body.is_winner ? 100 : 50, req.body.is_winner ? 250 : 0, req.params.id]
        );

        return {
            match_id: match.id,
            is_winner: req.body.is_winner,
            gamemode: match.gamemode,
            status: match.status,
            started_at: match.started_at,
            finished_at: match.finished_at,
        };
    });

    if (!result) {
        return reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Player not found' });
    }
    return reply.code(201).send(result);
});

// POST add new match to history
app.post<{ Body: { gamemode: string } }>( '/api/match_history' , { schema: addMatchHistorySchema }, async (req, reply) => {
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
// - ABANDONED: match closed, players added to player_history, no rewards
// - CANCELED:  match closed, nothing recorded for the players
// Only a STARTED match can be closed, so a retried request can't give rewards twice
type MatchPlayerResult = { id: number, is_winner: boolean };
type MatchEndStatus = 'FINISHED' | 'ABANDONED' | 'CANCELED';

app.patch<{ Params: { id: number }, Body: { finished_at: string, status: MatchEndStatus, players?: MatchPlayerResult[] } }>(
    '/api/match_history/:id', { schema: updateMatchSchema }, async (req, reply) => {
    const { finished_at, status, players = [] } = req.body;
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
                const reward = status === 'FINISHED' ? (p.is_winner ? MATCH_REWARDS.win : MATCH_REWARDS.loss) : { xp: 0, money: 0 };
                const { rows: [player] } = await client.query(
                    `UPDATE players SET xp = xp + $1, money = money + $2 WHERE id = $3
                     RETURNING id, xp, money`,
                    [reward.xp, reward.money, p.id]
                );
                results.push({ ...player, is_winner: p.is_winner, xp_gained: reward.xp, money_gained: reward.money });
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
