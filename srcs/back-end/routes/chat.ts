import { FastifyPluginAsync } from "fastify";
import { chatParamsSchema, sendMessageSchema } from "../schemas/social";
import {
    addSocialEventListener,
    publishSocialEvent,
    removeSocialEventListener,
} from "../social-events";

interface ChatMessage {
    id: string;
    sender_id: number;
    recipient_id: number;
    body: string;
    sent_at: Date;
}

const chatRoutes: FastifyPluginAsync = async (app) => {
    app.get('/chat/events', async (req, reply) => {
        const playerId = req.playerId;
        if (playerId === null) return reply.code(401).send();

        const connection = reply.raw;
        reply.hijack();
        connection.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no',
        });
        connection.write(': connected\n\n');

        addSocialEventListener(playerId, connection);

        const heartbeat = setInterval(() => {
            if (!connection.destroyed && !connection.write(': keep-alive\n\n')) connection.destroy();
        }, 25_000);

        connection.on('close', () => {
            clearInterval(heartbeat);
            removeSocialEventListener(playerId, connection);
        });
    });

    app.get<{ Params: { friendId: number } }>(
        '/chat/:friendId/messages', { schema: chatParamsSchema }, async (req, reply) => {
            const playerId = req.playerId;
            const friendId = req.params.friendId;
            const { rows: [friendship] } = await app.pg.query(
                `SELECT 1 FROM friendlist
                 WHERE invite_status = 'accepted'
                   AND ((player1 = $1 AND player2 = $2) OR (player1 = $2 AND player2 = $1))`,
                [playerId, friendId]
            );
            if (!friendship)
                return reply.code(403).send({ statusCode: 403, error: 'Forbidden', message: 'Chat is available to accepted friends only' });

            const { rows } = await app.pg.query(
                `SELECT id, sender_id, recipient_id, body, sent_at
                 FROM (
                     SELECT id, sender_id, recipient_id, body, sent_at
                     FROM chat_messages
                     WHERE (sender_id = $1 AND recipient_id = $2)
                        OR (sender_id = $2 AND recipient_id = $1)
                     ORDER BY id DESC
                     LIMIT 100
                 ) recent_messages
                 ORDER BY id ASC`,
                [playerId, friendId]
            );
            return rows;
        }
    );

    app.post<{ Params: { friendId: number }, Body: { body: string } }>(
        '/chat/:friendId/messages', { schema: sendMessageSchema }, async (req, reply) => {
            const playerId = req.playerId;
            const friendId = req.params.friendId;
            const body = req.body.body.trim();
            if (!body)
                return reply.code(400).send({ statusCode: 400, error: 'Bad Request', message: 'Message cannot be empty' });

            const { rows: [message] } = await app.pg.query(
                `INSERT INTO chat_messages (sender_id, recipient_id, body)
                 SELECT $1, $2, $3
                 WHERE EXISTS (
                     SELECT 1 FROM friendlist
                     WHERE invite_status = 'accepted'
                       AND ((player1 = $1 AND player2 = $2) OR (player1 = $2 AND player2 = $1))
                 )
                 RETURNING id, sender_id, recipient_id, body, sent_at`,
                [playerId, friendId, body]
            );
            if (!message)
                return reply.code(403).send({ statusCode: 403, error: 'Forbidden', message: 'Chat is available to accepted friends only' });

            publishSocialEvent(friendId, message);
            return reply.code(201).send(message);
        }
    );
};

export default chatRoutes;
import { FastifyPluginAsync } from "fastify";
import { chatParamsSchema, sendMessageSchema } from "../schemas/social";

interface ChatMessage {
    id: string;
    sender_id: number;
    recipient_id: number;
    body: string;
    sent_at: Date;
}

const listeners = new Map<number, Set<import("node:http").ServerResponse>>();

function publishMessage(playerId: number, message: ChatMessage) {
    const connections = listeners.get(playerId);
    if (!connections) return;

    const event = `event: message\ndata: ${JSON.stringify(message)}\n\n`;
    for (const connection of connections) {
        if (!connection.write(event)) connection.destroy();
    }
}

const chatRoutes: FastifyPluginAsync = async (app) => {
    app.get('/chat/events', async (req, reply) => {
        const playerId = req.playerId;
        if (playerId === null) return reply.code(401).send();

        const connection = reply.raw;
        reply.hijack();
        connection.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no',
        });
        connection.write(': connected\n\n');

        let playerConnections = listeners.get(playerId);
        if (!playerConnections) {
            playerConnections = new Set();
            listeners.set(playerId, playerConnections);
        }
        playerConnections.add(connection);

        const heartbeat = setInterval(() => {
            if (!connection.destroyed && !connection.write(': keep-alive\n\n')) connection.destroy();
        }, 25_000);

        connection.on('close', () => {
            clearInterval(heartbeat);
            playerConnections?.delete(connection);
            if (playerConnections?.size === 0) listeners.delete(playerId);
        });
    });

    app.get<{ Params: { friendId: number } }>(
        '/chat/:friendId/messages', { schema: chatParamsSchema }, async (req, reply) => {
            const playerId = req.playerId;
            const friendId = req.params.friendId;
            const { rows: [friendship] } = await app.pg.query(
                `SELECT 1 FROM friendlist
                 WHERE invite_status = 'accepted'
                   AND ((player1 = $1 AND player2 = $2) OR (player1 = $2 AND player2 = $1))`,
                [playerId, friendId]
            );
            if (!friendship)
                return reply.code(403).send({ statusCode: 403, error: 'Forbidden', message: 'Chat is available to accepted friends only' });

            const { rows } = await app.pg.query(
                `SELECT id, sender_id, recipient_id, body, sent_at
                 FROM (
                     SELECT id, sender_id, recipient_id, body, sent_at
                     FROM chat_messages
                     WHERE (sender_id = $1 AND recipient_id = $2)
                        OR (sender_id = $2 AND recipient_id = $1)
                     ORDER BY id DESC
                     LIMIT 100
                 ) recent_messages
                 ORDER BY id ASC`,
                [playerId, friendId]
            );
            return rows;
        }
    );

    app.post<{ Params: { friendId: number }, Body: { body: string } }>(
        '/chat/:friendId/messages', { schema: sendMessageSchema }, async (req, reply) => {
            const playerId = req.playerId;
            const friendId = req.params.friendId;
            const body = req.body.body.trim();
            if (!body)
                return reply.code(400).send({ statusCode: 400, error: 'Bad Request', message: 'Message cannot be empty' });

            const { rows: [message] } = await app.pg.query(
                `INSERT INTO chat_messages (sender_id, recipient_id, body)
                 SELECT $1, $2, $3
                 WHERE EXISTS (
                     SELECT 1 FROM friendlist
                     WHERE invite_status = 'accepted'
                       AND ((player1 = $1 AND player2 = $2) OR (player1 = $2 AND player2 = $1))
                 )
                 RETURNING id, sender_id, recipient_id, body, sent_at`,
                [playerId, friendId, body]
            );
            if (!message)
                return reply.code(403).send({ statusCode: 403, error: 'Forbidden', message: 'Chat is available to accepted friends only' });

            publishMessage(friendId, message);
            return reply.code(201).send(message);
        }
    );
};

export default chatRoutes;
