// Body of POST /api/auth/register and POST /api/auth/login
// username follows the same rule as the players table (VARCHAR(32))
// password: 8 characters minimum, 72 maximum to keep hashing time bounded
export const credentialsSchema = {
    body: {
        type: 'object',
        properties: {
            username: {type: 'string', minLength: 1, maxLength: 32},
            password: {type: 'string', minLength: 8, maxLength: 72},
        },
        required: ['username', 'password'],
        additionalProperties: false,
    }
};
