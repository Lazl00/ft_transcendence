import { FastifyPluginAsync } from "fastify";
import { chatParamsSchema, sendMessageSchema, typingSchema } from "../schemas/social";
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
    const publishPresenceToFriends = async (playerId: number, is_online: boolean) => {
        const { rows } = await app.pg.query(
            `SELECT CASE WHEN player1 = $1 THEN player2 ELSE player1 END AS friend_id
             FROM friendlist
             WHERE invite_status = 'accepted'
               AND (player1 = $1 OR player2 = $1)`,
            [playerId]
        );

        for (const { friend_id } of rows) {
            publishSocialEvent(friend_id, {
                type: 'presence',
                player_id: playerId,
                is_online,
            });
        }
    };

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

        const becameOnline = addSocialEventListener(playerId, connection);

        const heartbeat = setInterval(() => {
            if (!connection.destroyed && !connection.write(': keep-alive\n\n')) connection.destroy();
        }, 25_000);

        connection.on('close', () => {
            clearInterval(heartbeat);
            if (removeSocialEventListener(playerId, connection)) {
                void publishPresenceToFriends(playerId, false).catch((error) => {
                    req.log.error(error, 'Could not publish offline status');
                });
            }
        });

        if (becameOnline) {
            void publishPresenceToFriends(playerId, true).catch((error) => {
                req.log.error(error, 'Could not publish online status');
            });
        }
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

    app.post<{ Params: { friendId: number }; Body: { isTyping: boolean } }>(
        '/chat/:friendId/typing',
        { schema: typingSchema },
        async (req, reply) => {
            const playerId = req.playerId;
            const friendId = req.params.friendId;
        
            const { rows: [friendship] } = await app.pg.query(
                `SELECT 1 FROM friendlist
                 WHERE invite_status = 'accepted'
                   AND ((player1 = $1 AND player2 = $2) OR (player1 = $2 AND player2 = $1))`,
                [playerId, friendId]
            );
        
            if (!friendship) {
                return reply.code(403).send({
                    statusCode: 403,
                    error: 'Forbidden',
                    message: 'Chat is available to accepted friends only',
                });
            }
        
            publishSocialEvent(friendId, {
                type: 'typing',
                sender_id: playerId,
                recipient_id: friendId,
                is_typing: req.body.isTyping,
            });
        
            return reply.code(204).send();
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
