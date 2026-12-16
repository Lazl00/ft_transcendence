import { idParams } from "./common";

const friendParams = {
    type: 'object',
    properties: {
        id: { type: 'integer', minimum: 1, maximum: 2147483647 },
        friendId: { type: 'integer', minimum: 1, maximum: 2147483647 },
    },
    required: ['id', 'friendId'],
    additionalProperties: false,
} as const;

export const playerSearchSchema = {
    querystring: {
        type: 'object',
        properties: { q: { type: 'string', minLength: 1, maxLength: 32 } },
        required: ['q'],
        additionalProperties: false,
    },
} as const;

export const friendRequestSchema = {
    params: idParams,
    body: {
        type: 'object',
        properties: { friendId: { type: 'integer', minimum: 1, maximum: 2147483647 } },
        required: ['friendId'],
        additionalProperties: false,
    },
} as const;

export const friendActionSchema = { params: friendParams } as const;

export const chatParamsSchema = {
    params: {
        type: 'object',
        properties: { friendId: { type: 'integer', minimum: 1, maximum: 2147483647 } },
        required: ['friendId'],
        additionalProperties: false,
    },
} as const;

export const sendMessageSchema = {
    ...chatParamsSchema,
    body: {
        type: 'object',
        properties: { body: { type: 'string', minLength: 1, maxLength: 2000 } },
        required: ['body'],
        additionalProperties: false,
    },
} as const;

export const typingSchema = {
    ...chatParamsSchema,
    body: {
        type: 'object',
        properties: {
            isTyping: { type: 'boolean' },
        },
        required: ['isTyping'],
        additionalProperties: false,
    },
} as const;