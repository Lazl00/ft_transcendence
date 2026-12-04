import { idParams, idSchema } from "./common";

// Schema to add a match to history
export const addMatchHistorySchema = {
    body: {
        type: 'object',
        properties: {
            gamemode: {type: 'string', enum: ['CLASSIC']},
        },
        required: ['gamemode'],
        additionalProperties: false,
    }
};

// Schema for closing a match (match info + players results)
// players is required for FINISHED and ABANDONED, and not allowed for CANCELED
export const updateMatchSchema = {
    params: idParams,
    body: {
        type: 'object',
        properties: {
            finished_at: {type: 'string', format: 'date-time'},
            status: {type: 'string', enum: ['FINISHED', 'ABANDONED', 'CANCELED']},
            players: {
                type: 'array',
                minItems: 1,
                maxItems: 4,
                items: {
                    type: 'object',
                    properties: {
                        id: idSchema,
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
};

import { idParams, idSchema } from "./common";

// Schema to add a match to history
export const addMatchHistorySchema = {
    body: {
        type: 'object',
        properties: {
            gamemode: {type: 'string', enum: ['CLASSIC']},
        },
        required: ['gamemode'],
        additionalProperties: false,
    }
};

// Schema for closing a match (match info + players results)
// players is required for FINISHED and ABANDONED, and not allowed for CANCELED
export const updateMatchSchema = {
    params: idParams,
    body: {
        type: 'object',
        properties: {
            finished_at: {type: 'string', format: 'date-time'},
            status: {type: 'string', enum: ['FINISHED', 'ABANDONED', 'CANCELED']},
            players: {
                type: 'array',
                minItems: 1,
                maxItems: 4,
                items: {
                    type: 'object',
                    properties: {
                        id: idSchema,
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
};
