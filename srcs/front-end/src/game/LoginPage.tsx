import { useState, type FormEvent } from 'react';
import { isPlayerSession, type PlayerSession } from './PlayerSession';

interface LoginPageProps {
  onLogin: (player: PlayerSession) => void;
}

type Mode = 'login' | 'register';

// Error responses from the API look like { statusCode, error, message }
async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string') {
      return body.message;
    }
  } catch {
    // Not JSON: use the fallback message.
  }
  return fallback;
}

function LoginPage({ onLogin }: LoginPageProps) {
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isRegister = mode === 'register';
  const submitButtonClassName = 'rounded-[6px] border-0 bg-[#319490] p-4 text-white cursor-pointer [font:inherit] enabled:hover:bg-[#26706d] disabled:cursor-wait disabled:opacity-70';
  const modeButtonClassName = 'rounded-[6px] border-0 bg-transparent p-4 text-[#b7bac8] cursor-pointer [font-family:Arial,sans-serif] text-[0.95rem] leading-[1.8] underline enabled:hover:bg-transparent enabled:hover:text-white disabled:cursor-wait disabled:opacity-70';

  function switchMode() {
    setMode(isRegister ? 'login' : 'register');
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedUsername = username.trim();
    const trimmedEmail = email.trim();
    if (isRegister && !trimmedUsername) {
      setError('Enter a username to continue.');
      return;
    }
    if (!trimmedEmail) {
      setError('Enter an email to continue.');
      return;
    }
    if (password.length < 8) {
      setError('The password must be at least 8 characters long.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      // On success the server sets the session cookie (httpOnly, never visible here).
      const response = await fetch(isRegister ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isRegister
          ? { username: trimmedUsername, password, email: trimmedEmail }
          : { email: trimmedEmail, password }),
      });

      if (!response.ok) {
        const fallback = isRegister
          ? `Could not create your account (HTTP ${response.status}).`
          : `Could not sign in (HTTP ${response.status}).`;
        throw new Error(await readErrorMessage(response, fallback));
      }

      const result: unknown = await response.json();
      if (!isPlayerSession(result)) {
        throw new Error('The server returned an unexpected player profile.');
      }
      onLogin(result);
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Could not sign in.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      className="mx-auto mt-[15vh] flex w-[calc(100%-2rem)] max-w-lg flex-col items-center gap-8 text-center text-white font-['Press_Start_2P',_monospace]"
      aria-labelledby="login-title"
    >
      <h1 id="login-title" className="text-[#53d463] uppercase text-[clamp(2.5rem,12vw,5rem)]">
        Pokipo
      </h1>
      <form
        className="flex w-full flex-col items-stretch gap-4 text-[0.8rem] leading-[1.8]"
        onSubmit={handleSubmit}
      >
        {isRegister && (
          <>
            <label htmlFor="username">Username</label>
            <input
              id="username"
              name="username"
              className="min-w-0 rounded-[6px] border-2 border-[#319490] bg-[#171a27] p-4 text-white [font:1rem_Arial,sans-serif] focus-visible:outline-2 focus-visible:outline-[#53d463] focus-visible:outline-offset-2"
              autoComplete="username"
              maxLength={32}
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              disabled={isSubmitting}
            />
        </>
        )}
        <label htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          className="min-w-0 rounded-[6px] border-2 border-[#319490] bg-[#171a27] p-4 text-white [font:1rem_Arial,sans-serif] focus-visible:outline-2 focus-visible:outline-[#53d463] focus-visible:outline-offset-2"
          autoComplete="email"
          maxLength={128}
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={isSubmitting}
        />
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          className="min-w-0 rounded-[6px] border-2 border-[#319490] bg-[#171a27] p-4 text-white [font:1rem_Arial,sans-serif] focus-visible:outline-2 focus-visible:outline-[#53d463] focus-visible:outline-offset-2"
          autoComplete={isRegister ? 'new-password' : 'current-password'}
          minLength={8}
          maxLength={72}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={isSubmitting}
        />
        {error && (
          <p className="text-[0.95rem] text-[#ff8e8e] [font-family:Arial,sans-serif]" role="alert">
            {error}
          </p>
        )}
        <button className={submitButtonClassName} type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? (isRegister ? 'Creating account...' : 'Signing in...')
            : (isRegister ? 'Create account' : 'Play')}
        </button>
        <button
          type="button"
          className={modeButtonClassName}
          onClick={switchMode}
          disabled={isSubmitting}
        >
          {isRegister ? 'Already have an account? Log in' : 'No account yet? Create one'}
        </button>
      </form>
    </section>
  );
}

export default LoginPage;
