// username follows the same rule as the players table (VARCHAR(32))
// password: 8 characters minimum, 72 maximum to keep hashing time bounded
const username = {type: 'string', minLength: 1, maxLength: 32};
const password = {type: 'string', minLength: 8, maxLength: 72};

// Body of POST /api/auth/register
// email: 254 characters is the longest valid address
export const registerSchema = {
    body: {
        type: 'object',
        properties: {
            username,
            email: {type: 'string', format: 'email', maxLength: 254},
            password,
        },
        required: ['username', 'email', 'password'],
        additionalProperties: false,
    }
};

// Body of POST /api/auth/login
export const credentialsSchema = {
    body: {
        type: 'object',
        properties: {
            email: {type: 'string', format: 'email', maxLength: 254},
            password,
        },
        required: ['email', 'password'],
        additionalProperties: false,
    }
};
