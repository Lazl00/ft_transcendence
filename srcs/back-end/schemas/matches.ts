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
// left marks the player(s) who quit; an ABANDONED match needs at least one, a FINISHED match can't have any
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
                        left: {type: 'boolean', default: false},
                    },
                    required: ['id', 'is_winner'],
                    additionalProperties: false,
                },
            },
        },
        required: ['finished_at', 'status'],
        additionalProperties: false,
        allOf: [
            {
                if: { properties: { status: { const: 'CANCELED' } } },
                then: { not: { required: ['players'] } },
                else: { required: ['players'] },
            },
            {
                if: { properties: { status: { const: 'ABANDONED' } } },
                then: { properties: { players: { type: 'array', contains: { type: 'object', properties: { left: { const: true } }, required: ['left'] } } } },
            },
            {
                if: { properties: { status: { const: 'FINISHED' } } },
                then: { properties: { players: { not: { type: 'array', contains: { type: 'object', properties: { left: { const: true } }, required: ['left'] } } } } },
            },
        ],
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
                minItems: 2,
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
