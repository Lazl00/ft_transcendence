import { FastifyPluginAsync } from "fastify";
import type {} from "@fastify/websocket";
import type { WebSocket } from "ws";
import { randomInt } from "node:crypto";
import { closeMatch, MatchEndStatus, MatchPlayerOutcome, MatchPlayerResult } from "../services/matchResults";
import { MAX_PLAYERS, THIRD_PLAYER_WAIT_MS } from "../protocol";
import type { EndReason, OpponentInfo, PositionUpdate, ServerMessage } from "../protocol";

/* ========================================================================== */
/*  Tuning                                                                    */
/* ========================================================================== */

const MIN_PLAYERS = 2;              // a match needs at least 2 players, MAX_PLAYERS (3) is the cap
const COUNTDOWN_MS = 3000;          // 3-2-1 once all the players have loaded the map
const READY_TIMEOUT_MS = 15_000;    // a player who never loads the map is dropped (or the match is canceled)
const MAX_RACE_MS = 10 * 60_000;    // nobody finished: the match is canceled
// A `finish` earlier than this is impossible (bot / forged message). Set it from your map:
// roughly (map length in px) / (dash speed 650 px/s) is a safe lower bound.
const MIN_FINISH_MS = 5_000;
const MIN_POS_INTERVAL_MS = 25;     // clients send every 50 ms, extra messages are dropped
const HEARTBEAT_MS = 25_000;        // ping to detect dead connections (and keep nginx from closing idle ones)

/* ========================================================================== */
/*  Types                                                                     */
/* ========================================================================== */

// forming = in a pending group (2 players found each other, waiting up to 8 s for a 3rd one)
type ConnStatus = 'idle' | 'queued' | 'forming' | 'matching' | 'in_room';

type Conn = {
    playerId: number;
    socket: WebSocket;
    alive: boolean;
    status: ConnStatus;
    room: Room | null;
};

// active       : still in the match
// left_early   : left before the GO (nobody is punished, not recorded in the database)
// left_racing  : left during the race (recorded as a loss, without rewards)
type SlotState = 'active' | 'left_early' | 'left_racing';

type Slot = {
    conn: Conn;
    info: OpponentInfo;
    ready: boolean;
    lastPosAt: number;
    state: SlotState;
};

type Room = {
    matchId: number;
    seed: number;
    state: 'waiting_ready' | 'countdown' | 'racing' | 'ended';
    slots: Slot[];                  // 2 or 3, in join order (slots never get removed, see Slot.state)
    startAt: number;                // server clock (ms) of the GO signal: finish times are measured from here
    timers: NodeJS.Timeout[];
};

// The players who found each other and wait for a possible extra player
type Group = {
    members: Conn[];
    deadline: number;               // server clock (ms): the match starts then at the latest
    timer: NodeJS.Timeout;
};

type Outcome =
    | { status: 'FINISHED'; winner: Slot; timeMs: number }
    | { status: 'ABANDONED' }                                   // only one active player left: he wins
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

// Online races (2 or 3 players): GET /api/online (WebSocket upgrade). Requires a logged-in session (cookie),
// the same auth as the HTTP routes. All the state lives in memory: one server process only.
const onlineRoutes: FastifyPluginAsync = async (app) => {
    const conns = new Map<number, Conn>();      // one connection per player
    const queue: Conn[] = [];
    let pending: Group | null = null;           // at most one group waits for a 3rd player at a time

    const isOpen = (conn: Conn) => conn.socket.readyState === conn.socket.OPEN;

    const send = (conn: Conn, msg: ServerMessage) => {
        if (isOpen(conn))
            conn.socket.send(JSON.stringify(msg));
    };

    const clearTimers = (room: Room) => {
        room.timers.forEach(clearTimeout);
        room.timers = [];
    };

    const fetchInfos = async (ids: number[]): Promise<Map<number, OpponentInfo>> => {
        const { rows } = await app.pg.query(
            'SELECT id, username, avatar_path FROM players WHERE id = ANY($1::int[])', [ids]);
        const infos: OpponentInfo[] = rows;
        return new Map(infos.map((i) => [i.id, i]));
    };

    /* ---------------------------------------------------------------------- */
    /*  Matchmaking                                                           */
    /* ---------------------------------------------------------------------- */

    const takeFromQueue = (): Conn | undefined => {
        while (queue.length > 0) {
            const conn = queue.shift()!;
            if (isOpen(conn)) return conn;
            conn.status = 'idle';
        }
        return undefined;
    };

    // Puts players (e.g. the survivors of a dissolved group) back at the FRONT of the queue
    const requeue = (list: Conn[]) => {
        for (const conn of [...list].reverse()) {
            if (!isOpen(conn)) {
                conn.status = 'idle';
                continue;
            }
            conn.status = 'queued';
            queue.unshift(conn);
            send(conn, { type: 'queued' });
        }
        matchmake();
    };

    // Tells the members of a group who they are matched with (they see the "waiting for a 3rd player" screen)
    const notifyLobby = async (group: Group) => {
        try {
            const infos = await fetchInfos(group.members.map((c) => c.playerId));
            if (pending !== group) return;      // the group started or dissolved in the meantime
            const waitMs = Math.max(0, group.deadline - Date.now());
            for (const conn of group.members) {
                const opponents = group.members
                    .filter((other) => other !== conn)
                    .map((other) => infos.get(other.playerId))
                    .filter((info): info is OpponentInfo => info !== undefined);
                send(conn, { type: 'lobby', opponents, waitMs });
            }
        } catch (err) {
            app.log.error(err, 'Could not send the lobby message');
        }
    };

    const startGroup = (members: Conn[]) => {
        for (const conn of members) conn.status = 'forming';
        const group: Group = {
            members,
            deadline: Date.now() + THIRD_PLAYER_WAIT_MS,
            timer: undefined as unknown as NodeJS.Timeout,
        };
        group.timer = setTimeout(() => launchGroup(group), THIRD_PLAYER_WAIT_MS);
        pending = group;
        void notifyLobby(group);
    };

    // The group is complete (3 players) or its waiting time is over: start the match
    const launchGroup = (group: Group) => {
        if (pending !== group) return;
        pending = null;
        clearTimeout(group.timer);

        const open = group.members.filter(isOpen);
        for (const conn of group.members) {
            if (!isOpen(conn)) conn.status = 'idle';
        }

        if (open.length >= MIN_PLAYERS)
            void createRoom(open);
        else
            requeue(open);
        matchmake();
    };

    // A member of the pending group left (leave_queue / disconnect)
    const leaveGroup = (conn: Conn) => {
        const group = pending;
        if (!group || !group.members.includes(conn)) return;

        group.members = group.members.filter((c) => c !== conn);
        conn.status = 'idle';

        if (group.members.length < MIN_PLAYERS) {
            // Not enough players anymore: the group dissolves, the survivors go back in the queue
            clearTimeout(group.timer);
            pending = null;
            requeue(group.members);
        }
    };

    const matchmake = () => {
        for (;;) {
            // 1) A group is waiting: the next player in the queue joins it
            if (pending) {
                const next = takeFromQueue();
                if (!next) return;
                next.status = 'forming';
                pending.members.push(next);
                if (pending.members.length >= MAX_PLAYERS)
                    launchGroup(pending);               // 3 players: no need to wait
                continue;
            }

            // 2) No group: two players in the queue form one
            if (queue.length < MIN_PLAYERS) return;
            const a = takeFromQueue();
            const b = takeFromQueue();
            if (!a || !b) {
                const lonely = a ?? b;
                if (lonely) queue.unshift(lonely);
                return;
            }
            startGroup([a, b]);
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
        matchmake();
    };

    // leave_queue: works in the queue and in a pending group
    const leaveMatchmaking = (conn: Conn) => {
        const i = queue.indexOf(conn);
        if (i !== -1) queue.splice(i, 1);
        if (conn.status === 'queued') conn.status = 'idle';
        if (conn.status === 'forming') leaveGroup(conn);
    };

    const cancelMatchRow = async (matchId: number) => {
        try {
            await app.pg.transact((client) => closeMatch(client, matchId, null, 'CANCELED', [], 'server'));
        } catch (err) {
            app.log.error(err, 'Could not cancel online match row');
        }
    };

    const createRoom = async (members: Conn[]) => {
        for (const conn of members) conn.status = 'matching';
        let matchId: number;
        let infos: Map<number, OpponentInfo>;
        try {
            infos = await fetchInfos(members.map((c) => c.playerId));
            const { rows: [match] } = await app.pg.query(
                `INSERT INTO match_history (gamemode) VALUES ('ONLINE') RETURNING id`);
            matchId = match.id;
        } catch (err) {
            app.log.error(err, 'Could not create online match');
            for (const conn of members) {
                conn.status = 'idle';
                send(conn, { type: 'error', message: 'Could not create the match' });
            }
            return;
        }

        const missingInfo = members.some((c) => !infos.has(c.playerId));
        const gone = members.filter((c) => !isOpen(c));
        if (missingInfo || gone.length > 0) {
            // Somebody left while we were creating the match: cancel it and put the others back in the queue
            await cancelMatchRow(matchId);
            for (const conn of members) {
                conn.status = 'idle';
                if (isOpen(conn)) enqueue(conn);
            }
            return;
        }

        const room: Room = {
            matchId,
            seed: randomInt(0, 2 ** 31),
            state: 'waiting_ready',
            slots: members.map((conn) => ({
                conn,
                info: infos.get(conn.playerId)!,
                ready: false,
                lastPosAt: 0,
                state: 'active' as const,
            })),
            startAt: 0,
            timers: [],
        };
        for (const conn of members) {
            conn.room = room;
            conn.status = 'in_room';
        }

        room.timers.push(setTimeout(() => onReadyTimeout(room), READY_TIMEOUT_MS));

        // Same seed for everybody: map_gen(seed) builds the same level on all the clients
        for (const slot of room.slots) {
            send(slot.conn, {
                type: 'match_found',
                matchId,
                seed: room.seed,
                opponents: room.slots.filter((s) => s !== slot).map((s) => s.info),
            });
        }
    };

    /* ---------------------------------------------------------------------- */
    /*  Race flow                                                             */
    /* ---------------------------------------------------------------------- */

    const slotOf = (conn: Conn): Slot | undefined => conn.room?.slots.find((s) => s.conn === conn);
    const activeSlots = (room: Room): Slot[] => room.slots.filter((s) => s.state === 'active');

    const startCountdown = (room: Room) => {
        clearTimers(room);
        room.state = 'countdown';
        room.startAt = Date.now() + COUNTDOWN_MS;
        for (const slot of activeSlots(room))
            send(slot.conn, { type: 'countdown', ms: COUNTDOWN_MS });

        room.timers.push(setTimeout(() => {
            room.state = 'racing';
            room.timers.push(setTimeout(() => {
                void endRoom(room, { status: 'CANCELED', reason: 'timeout' });
            }, MAX_RACE_MS));
        }, COUNTDOWN_MS));
    };

    // Somebody is no longer part of the match (disconnect, or never loaded the map)
    const dropSlot = (room: Room, slot: Slot, notifyDropped: boolean) => {
        if (room.state === 'ended' || slot.state !== 'active') return;

        slot.state = room.state === 'racing' ? 'left_racing' : 'left_early';

        // The others keep racing, they just see the ghost disappear
        for (const other of activeSlots(room))
            send(other.conn, { type: 'opponent_disconnected', id: slot.conn.playerId });

        if (notifyDropped) {
            // Still connected (never loaded the map): tell him the match is canceled for him
            send(slot.conn, {
                type: 'end', reason: 'canceled', winnerId: null, youWon: false, timeMs: null,
                saved: true, xpGained: 0, moneyGained: 0, newAchievements: [],
            });
            slot.conn.room = null;
            slot.conn.status = 'idle';
        }

        const active = activeSlots(room);
        if (room.state === 'racing') {
            // Before the GO nobody is punished (CANCELED), during the race only the last one standing wins
            if (active.length < MIN_PLAYERS)
                void endRoom(room, { status: 'ABANDONED' });
        } else if (active.length < MIN_PLAYERS) {
            void endRoom(room, { status: 'CANCELED', reason: 'opponent_left' });
        } else if (room.state === 'waiting_ready' && active.every((s) => s.ready)) {
            // The one who left was the only one we were waiting for
            startCountdown(room);
        }
    };

    // Somebody never loaded the map: the others race without him if there are at least 2 of them
    const onReadyTimeout = (room: Room) => {
        if (room.state !== 'waiting_ready') return;

        const active = activeSlots(room);
        if (active.filter((s) => s.ready).length < MIN_PLAYERS) {
            void endRoom(room, { status: 'CANCELED', reason: 'canceled' });
            return;
        }
        for (const slot of active.filter((s) => !s.ready))
            dropSlot(room, slot, true);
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

        if (!room || !slot || slot.state !== 'active' || room.state !== 'waiting_ready')
        {
            return;
        }

        slot.ready = true;

        app.log.info({
            matchId: room.matchId,
            players: room.slots.map((s) => ({
                playerId: s.conn.playerId,
                ready: s.ready,
                state: s.state
            }))
        }, '[ONLINE] Ready status');

        if (activeSlots(room).every((s) => s.ready))
        {
            app.log.info({ matchId: room.matchId }, '[ONLINE] All players ready');
            startCountdown(room);
        }
    };

    const onPosition = (conn: Conn, msg: Record<string, unknown>) => {
        const room = conn.room;
        const slot = slotOf(conn);
        if (!room || !slot || slot.state !== 'active' || room.state !== 'racing') return;

        const now = Date.now();
        if (now - slot.lastPosAt < MIN_POS_INTERVAL_MS) return;
        slot.lastPosAt = now;

        const pos = parsePosition(msg);
        if (!pos) return;
        for (const other of activeSlots(room)) {
            if (other !== slot)
                send(other.conn, { type: 'opponent_pos', id: conn.playerId, ...pos });
        }
    };

    // First `finish` received while racing wins: the server's clock decides, not the clients'
    const onFinish = (conn: Conn) => {
        const room = conn.room;
        const slot = slotOf(conn);
        if (!room || !slot || slot.state !== 'active' || room.state !== 'racing') return;

        const timeMs = Date.now() - room.startAt;
        if (timeMs < MIN_FINISH_MS) {
            app.log.warn({ playerId: conn.playerId, timeMs }, 'Rejected impossible finish time');
            send(conn, { type: 'error', message: 'Invalid finish' });
            return;
        }
        void endRoom(room, { status: 'FINISHED', winner: slot, timeMs });
    };

    // Closes the match in the database, then tells the remaining players how it ended
    const endRoom = async (room: Room, outcome: Outcome) => {
        if (room.state === 'ended') return;     // two events can end a room at the same time (finish + disconnect)
        room.state = 'ended';
        clearTimers(room);

        const active = activeSlots(room);       // the ones still connected and in the match: they get the `end` message
        // Players who left during the race: a loss, no rewards (left: true)
        const leavers: MatchPlayerResult[] = room.slots
            .filter((s) => s.state === 'left_racing')
            .map((s) => ({ id: s.conn.playerId, is_winner: false, left: true }));

        let players: MatchPlayerResult[] = [];
        let winnerId: number | null = null;
        let reason: EndReason = 'canceled';
        let timeMs: number | null = null;

        if (outcome.status === 'FINISHED') {
            winnerId = outcome.winner.conn.playerId;
            reason = 'finished';
            timeMs = outcome.timeMs;
            players = [
                { id: winnerId, is_winner: true, finish_time_ms: outcome.timeMs },
                ...active.filter((s) => s !== outcome.winner).map((s) => ({ id: s.conn.playerId, is_winner: false })),
                ...leavers,
            ];
        } else if (outcome.status === 'ABANDONED') {
            const stayer = active[0];
            winnerId = stayer ? stayer.conn.playerId : null;
            reason = 'opponent_left';
            players = [
                ...(stayer ? [{ id: stayer.conn.playerId, is_winner: true }] : []),
                ...leavers,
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

        for (const slot of active) {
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

    // Disconnect: in the queue / a pending group he is simply removed; in a match see dropSlot
    const onDisconnect = (conn: Conn) => {
        if (conns.get(conn.playerId) === conn) conns.delete(conn.playerId);
        leaveMatchmaking(conn);

        const room = conn.room;
        const slot = slotOf(conn);
        if (!room || !slot) return;

        dropSlot(room, slot, false);
        conn.room = null;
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
    app.addHook('onClose', async () => {
        clearInterval(heartbeat);
        if (pending) clearTimeout(pending.timer);
    });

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
                case 'leave_queue': leaveMatchmaking(conn); break;
                case 'ready':       onReady(conn); break;
                case 'pos':         onPosition(conn, msg); break;
                case 'finish':      onFinish(conn); break;
            }
        });
    });
};

export default onlineRoutes;