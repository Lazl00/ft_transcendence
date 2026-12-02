// Shared schemas used by several route modules

// Any database id: a positive integer within the Postgres INT range
export const idSchema = { type: 'integer', minimum: 1, maximum: 2147483647 } as const;

// Params for routes with an :id in the URL
// Rejects non-integer ids and ids outside the Postgres INT range with a 400
export const idParams = {
    type: 'object',
    properties: { id: idSchema },
    required: ['id'],
    additionalProperties: false,
} as const;

// Shared schema for routes with a player :id in the URL and no body
export const playerParamsSchema = {
    params: idParams,
};
