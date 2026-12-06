import argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";

// Name of the cookie holding the session token, and how long a session lasts
export const SESSION_COOKIE = 'sid';
export const SESSION_TTL_DAYS = 7;
const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

// httpOnly: JavaScript can't read the cookie, so an XSS can't steal the session
// secure: only sent over HTTPS (nginx)
// sameSite strict: never sent by requests coming from another site (CSRF protection)
// path /api: the cookie is only sent to the API, not with the page or its assets
export const SESSION_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/api',
    maxAge: SESSION_TTL_MS / 1000, // in seconds
} as const;

// Hash a password with argon2id, using the library's default settings
// The returned string holds the salt and the settings: $argon2id$v=19$m=..,t=..,p=..$<salt>$<hash>
export const hashPassword = (password: string): Promise<string> =>
    argon2.hash(password, { type: argon2.argon2id });

// Check a password against a stored argon2 string (salt and settings are read from it)
export const verifyPassword = (password: string, storedHash: string): Promise<boolean> =>
    argon2.verify(storedHash, password);

// Hash of a random password, used when the username doesn't exist:
// login still runs one argon2 verify, so a missing user takes as long as a wrong password
// and the response time doesn't tell which usernames exist
let dummyHash: Promise<string> | undefined;
export const verifyDummyPassword = async (password: string): Promise<false> => {
    dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
    await argon2.verify(await dummyHash, password);
    return false;
};

// Random session token given to the browser (256 bits)
export const newSessionToken = (): string => randomBytes(32).toString('base64url');

// Only the sha256 of the token is stored in the database
// A fast hash is fine here: the token is random and long, unlike a password
export const hashToken = (token: string): string =>
    createHash('sha256').update(token).digest('hex');

// When a session created now expires
export const sessionExpiry = (): Date => new Date(Date.now() + SESSION_TTL_MS);
