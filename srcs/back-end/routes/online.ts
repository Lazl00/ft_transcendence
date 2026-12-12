import { FastifyPluginAsync } from "fastify";
import type {} from "@fastify/websocket";
import type { WebSocket } from "ws";
import { randomInt } from "node:crypto";
import { closeMatch, MatchEndStatus, MatchPlayerOutcome, MatchPlayerResult } from "../services/matchResults";
import type { EndReason, OpponentInfo, PositionUpdate, ServerMessage } from "../protocol";

/* ========================================================================== */
/*  Tuning                                                                    */
/* ========================================================================== */

const COUNTDOWN_MS = 3000;          // 3-2-1 once both players have loaded the map
const READY_TIMEOUT_MS = 15_000;    // a player who never loads the map cancels the match
const MAX_RACE_MS = 10 * 60_000;    // nobody finished: the match is canceled
// A `finish` earlier than this is impossible (bot / forged message). Set it from your map:
// roughly (map length in px) / (dash speed 650 px/s) is a safe lower bound.
const MIN_FINISH_MS = 5_000;
const MIN_POS_INTERVAL_MS = 25;     // clients send every 50 ms, extra messages are dropped
const HEARTBEAT_MS = 25_000;        // ping to detect dead connections (and keep nginx from closing idle ones)

/* ========================================================================== */
/*  Types                                                                     */
/* ========================================================================== */

type ConnStatus = 'idle' | 'queued' | 'matching' | 'in_room';

type Conn = {
    playerId: number;
    socket: WebSocket;
    alive: boolean;
    status: ConnStatus;
    room: Room | null;
};

type Slot = {
    conn: Conn;
    info: OpponentInfo;
    ready: boolean;
    lastPosAt: number;
};

type Room = {
    matchId: number;
    seed: number;
    state: 'waiting_ready' | 'countdown' | 'racing' | 'ended';
    slots: [Slot, Slot];
    startAt: number;                // server clock (ms) of the GO signal: finish times are measured from here
    timers: NodeJS.Timeout[];
};

type Outcome =
    | { status: 'FINISHED'; winner: Slot; timeMs: number }
    | { status: 'ABANDONED'; leaver: Slot }
    | { status: 'CANCELED'; reason: EndReason };

/* ========================================================================== */
/*  Message validation (everything coming from the socket is untrusted)       */
/* ========================================================================== */

const isCoord = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1_000_000;

function parsePosition(m: Record<string, unknown>): PositionUpdate | null {
    if (!isCoord(m.x) || !isCoord(m.y) || !isCoord(m.vx) || !isCoord(m.vy))
        return null;
    if (m.facing !== 1 && m.facing !== -1)
        return null;
    if (typeof m.dashing !== 'boolean' || typeof m.gliding !== 'boolean' || typeof m.onFloor !== 'boolean')
        return null;
    return { x: m.x, y: m.y, vx: m.vx, vy: m.vy, facing: m.facing, dashing: m.dashing, gliding: m.gliding, onFloor: m.onFloor };
}

/* ========================================================================== */
/*  Plugin                                                                    */
/* ========================================================================== */

// Online races: GET /api/online (WebSocket upgrade). Requires a logged-in session (cookie),
// the same auth as the HTTP routes. All the state lives in memory: one server process only.
const onlineRoutes: FastifyPluginAsync = async (app) => {
    const conns = new Map<number, Conn>();      // one connection per player
    const queue: Conn[] = [];

    const send = (conn: Conn, msg: ServerMessage) => {
        if (conn.socket.readyState === conn.socket.OPEN)
            conn.socket.send(JSON.stringify(msg));
    };

    const clearTimers = (room: Room) => {
        room.timers.forEach(clearTimeout);
        room.timers = [];
    };

    const removeFromQueue = (conn: Conn) => {
        const i = queue.indexOf(conn);
        if (i !== -1) queue.splice(i, 1);
        if (conn.status === 'queued') conn.status = 'idle';
    };

    /* ---------------------------------------------------------------------- */
    /*  Matchmaking                                                           */
    /* ---------------------------------------------------------------------- */

    const takeFromQueue = (): Conn | undefined => {
        while (queue.length > 0) {
            const conn = queue.shift()!;
            if (conn.socket.readyState === conn.socket.OPEN) return conn;
            conn.status = 'idle';
        }
        return undefined;
    };

    const tryMatch = () => {
        while (queue.length >= 2) {
            const a = takeFromQueue();
            const b = takeFromQueue();
            if (a && b) {
                void createRoom(a, b);
            } else {
                const lonely = a ?? b;
                if (lonely) queue.push(lonely);
            }
        }
    };

    const enqueue = (conn: Conn) => {
        if (conn.status !== 'idle')
        {
            app.log.warn({ playerId: conn.playerId, status: conn.status }, '[ONLINE] Queue ignored');
            return;
        }
        conn.status = 'queued';
        queue.push(conn);
        send(conn, { type: 'queued' });
        tryMatch();
    };

    const cancelMatchRow = async (matchId: number) => {
        try {
            await app.pg.transact((client) => closeMatch(client, matchId, null, 'CANCELED', [], 'server'));
        } catch (err) {
            app.log.error(err, 'Could not cancel online match row');
        }
    };

    const createRoom = async (a: Conn, b: Conn) => {
        a.status = b.status = 'matching';
        let matchId: number;
        let infos: OpponentInfo[];
        try {
            const { rows } = await app.pg.query(
                'SELECT id, username, avatar_path FROM players WHERE id = ANY($1::int[])', [[a.playerId, b.playerId]]);
            infos = rows;
            const { rows: [match] } = await app.pg.query(
                `INSERT INTO match_history (gamemode) VALUES ('ONLINE') RETURNING id`);
            matchId = match.id;
        } catch (err) {
            app.log.error(err, 'Could not create online match');
            for (const c of [a, b]) {
                c.status = 'idle';
                send(c, { type: 'error', message: 'Could not create the match' });
            }
            return;
        }

        const infoA = infos.find((i) => i.id === a.playerId);
        const infoB = infos.find((i) => i.id === b.playerId);
        const gone = [a, b].filter((c) => c.socket.readyState !== c.socket.OPEN);
        if (!infoA || !infoB || gone.length > 0) {
            // Somebody left while we were creating the match: cancel it and put the other player back in the queue
            await cancelMatchRow(matchId);
            for (const c of [a, b]) {
                c.status = 'idle';
                if (c.socket.readyState === c.socket.OPEN) enqueue(c);
            }
            return;
        }

        const room: Room = {
            matchId,
            seed: randomInt(0, 2 ** 31),
            state: 'waiting_ready',
            slots: [
                { conn: a, info: infoA, ready: false, lastPosAt: 0 },
                { conn: b, info: infoB, ready: false, lastPosAt: 0 },
            ],
            startAt: 0,
            timers: [],
        };
        a.room = b.room = room;
        a.status = b.status = 'in_room';

        room.timers.push(setTimeout(() => {
            void endRoom(room, { status: 'CANCELED', reason: 'canceled' });
        }, READY_TIMEOUT_MS));

        // Same seed for both: map_gen(seed) builds the same level on both clients
        send(a, { type: 'match_found', matchId, seed: room.seed, opponent: infoB });
        send(b, { type: 'match_found', matchId, seed: room.seed, opponent: infoA });
    };

    /* ---------------------------------------------------------------------- */
    /*  Race flow                                                             */
    /* ---------------------------------------------------------------------- */

    const slotOf = (conn: Conn): Slot | undefined => conn.room?.slots.find((s) => s.conn === conn);
    const otherSlot = (room: Room, slot: Slot): Slot => (room.slots[0] === slot ? room.slots[1] : room.slots[0]);

    const startCountdown = (room: Room) => {
        clearTimers(room);
        room.state = 'countdown';
        room.startAt = Date.now() + COUNTDOWN_MS;
        for (const slot of room.slots)
            send(slot.conn, { type: 'countdown', ms: COUNTDOWN_MS });

        room.timers.push(setTimeout(() => {
            room.state = 'racing';
            room.timers.push(setTimeout(() => {
                void endRoom(room, { status: 'CANCELED', reason: 'timeout' });
            }, MAX_RACE_MS));
        }, COUNTDOWN_MS));
    };

    const onReady = (conn: Conn) =>
    {
        const room = conn.room;
        const slot = slotOf(conn);

        app.log.info({
            playerId: conn.playerId,
            matchId: room?.matchId,
            state: room?.state,
            hasSlot: !!slot
        }, '[ONLINE] Ready received');

        if (!room || !slot || room.state !== 'waiting_ready')
        {
            return;
        }

        slot.ready = true;

        app.log.info({
            matchId: room.matchId,
            players: room.slots.map((s) => ({
                playerId: s.conn.playerId,
                ready: s.ready
            }))
        }, '[ONLINE] Ready status');

        if (room.slots.every((s) => s.ready))
        {
            app.log.info({ matchId: room.matchId }, '[ONLINE] Both players ready');
            startCountdown(room);
        }
};

    const onPosition = (conn: Conn, msg: Record<string, unknown>) => {
        const room = conn.room;
        const slot = slotOf(conn);
        if (!room || !slot || room.state !== 'racing') return;

        const now = Date.now();
        if (now - slot.lastPosAt < MIN_POS_INTERVAL_MS) return;
        slot.lastPosAt = now;

        const pos = parsePosition(msg);
        if (!pos) return;
        send(otherSlot(room, slot).conn, { type: 'opponent_pos', ...pos });
    };

    // First `finish` received while racing wins: the server's clock decides, not the clients'
    const onFinish = (conn: Conn) => {
        const room = conn.room;
        const slot = slotOf(conn);
        if (!room || !slot || room.state !== 'racing') return;

        const timeMs = Date.now() - room.startAt;
        if (timeMs < MIN_FINISH_MS) {
            app.log.warn({ playerId: conn.playerId, timeMs }, 'Rejected impossible finish time');
            send(conn, { type: 'error', message: 'Invalid finish' });
            return;
        }
        void endRoom(room, { status: 'FINISHED', winner: slot, timeMs });
    };

    // Closes the match in the database, then tells both players how it ended
    const endRoom = async (room: Room, outcome: Outcome) => {
        if (room.state === 'ended') return;     // two events can end a room at the same time (finish + disconnect)
        room.state = 'ended';
        clearTimers(room);

        let players: MatchPlayerResult[] = [];
        let winnerId: number | null = null;
        let reason: EndReason = 'canceled';
        let timeMs: number | null = null;

        if (outcome.status === 'FINISHED') {
            const loser = otherSlot(room, outcome.winner);
            winnerId = outcome.winner.conn.playerId;
            reason = 'finished';
            timeMs = outcome.timeMs;
            players = [
                { id: winnerId, is_winner: true, finish_time_ms: outcome.timeMs },
                { id: loser.conn.playerId, is_winner: false },
            ];
        } else if (outcome.status === 'ABANDONED') {
            const stayer = otherSlot(room, outcome.leaver);
            winnerId = stayer.conn.playerId;
            reason = 'opponent_left';
            players = [
                { id: stayer.conn.playerId, is_winner: true },
                { id: outcome.leaver.conn.playerId, is_winner: false, left: true },
            ];
        } else {
            reason = outcome.reason;
        }

        const status: MatchEndStatus = outcome.status;
        const outcomes = new Map<number, MatchPlayerOutcome>();
        let saved = true;
        try {
            const result = await app.pg.transact((client) =>
                closeMatch(client, room.matchId, null, status, players, 'server'));
            for (const p of result.players) outcomes.set(p.id, p);
        } catch (err) {
            saved = false;
            app.log.error(err, 'Could not save online match result');
        }

        for (const slot of room.slots) {
            const mine = outcomes.get(slot.conn.playerId);
            slot.conn.room = null;
            slot.conn.status = 'idle';
            send(slot.conn, {
                type: 'end',
                reason,
                winnerId,
                youWon: winnerId === slot.conn.playerId,
                timeMs,
                saved,
                xpGained: mine?.xp_gained ?? 0,
                moneyGained: mine?.money_gained ?? 0,
                newAchievements: mine?.new_achievements ?? [],
            });
        }
    };

    // Disconnect: before the GO nobody is punished (CANCELED), during the race the leaver loses (ABANDONED)
    const onDisconnect = (conn: Conn) => {
        if (conns.get(conn.playerId) === conn) conns.delete(conn.playerId);
        removeFromQueue(conn);

        const room = conn.room;
        const slot = slotOf(conn);
        if (!room || !slot || room.state === 'ended') return;

        if (room.state === 'racing')
            void endRoom(room, { status: 'ABANDONED', leaver: slot });
        else
            void endRoom(room, { status: 'CANCELED', reason: 'opponent_left' });
    };

    /* ---------------------------------------------------------------------- */
    /*  Heartbeat                                                             */
    /* ---------------------------------------------------------------------- */

    const heartbeat = setInterval(() => {
        for (const conn of conns.values()) {
            if (!conn.alive) {
                conn.socket.terminate();    // fires 'close', which cleans up
                continue;
            }
            conn.alive = false;
            conn.socket.ping();
        }
    }, HEARTBEAT_MS);
    app.addHook('onClose', async () => { clearInterval(heartbeat); });

    /* ---------------------------------------------------------------------- */
    /*  Route                                                                 */
    /* ---------------------------------------------------------------------- */

    app.get('/online', { websocket: true }, (socket, req) => {
        // The auth plugin already checked the session cookie of the upgrade request
        const playerId = req.playerId;
        if (typeof playerId !== 'number') {
            socket.close(4401, 'unauthorized');
            return;
        }

        // Optional protection against cross-site WebSocket hijacking: set WS_ALLOWED_ORIGIN=https://your.site
        const allowedOrigin = process.env.WS_ALLOWED_ORIGIN;
        if (allowedOrigin && req.headers.origin !== allowedOrigin) {
            socket.close(4403, 'forbidden origin');
            return;
        }

        // A second tab / device replaces the first connection (which is then handled as a disconnect)
        conns.get(playerId)?.socket.close(4000, 'replaced by a new connection');

        const conn: Conn = { playerId, socket, alive: true, status: 'idle', room: null };
        conns.set(playerId, conn);

        socket.on('pong', () => { conn.alive = true; });
        socket.on('close', () => onDisconnect(conn));
        socket.on('error', (err) => req.log.warn(err, 'WebSocket error'));

        socket.on('message', (raw) => {
            let msg: Record<string, unknown>;
            try {
                const parsed: unknown = JSON.parse(raw.toString());
                if (typeof parsed !== 'object' || parsed === null) return;
                msg = parsed as Record<string, unknown>;
            } catch {
                return;
            }

            switch (msg.type) {
                case 'queue':       enqueue(conn); break;
                case 'leave_queue': removeFromQueue(conn); break;
                case 'ready':       onReady(conn); break;
                case 'pos':         onPosition(conn, msg); break;
                case 'finish':      onFinish(conn); break;
            }
        });
    });
};

export default onlineRoutes;
