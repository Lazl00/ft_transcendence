import { useState, type FormEvent } from 'react';
import { isPlayerSession, type PlayerSession } from './PlayerSession';
import './LoginPage.css';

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

  function switchMode() {
    setMode(isRegister ? 'login' : 'register');
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedUsername = username.trim();
    const trimmedEmail = email.trim();
    if (!trimmedUsername) {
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
        body: JSON.stringify({ username: trimmedUsername, password, email: trimmedEmail }),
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
    <section className="login-page" aria-labelledby="login-title">
      <h1 id="login-title">Pokipo</h1>
      <form className="login-form" onSubmit={handleSubmit}>
        <label htmlFor="username">Username</label>
        <input
          id="username"
          name="username"
          autoComplete="username"
          maxLength={32}
          required
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          disabled={isSubmitting}
        />
        <label htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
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
          autoComplete={isRegister ? 'new-password' : 'current-password'}
          minLength={8}
          maxLength={72}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={isSubmitting}
        />
        {error && <p className="login-error" role="alert">{error}</p>}
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? (isRegister ? 'Creating account...' : 'Signing in...')
            : (isRegister ? 'Create account' : 'Play')}
        </button>
        <button type="button" className="login-switch" onClick={switchMode} disabled={isSubmitting}>
          {isRegister ? 'Already have an account? Log in' : 'No account yet? Create one'}
        </button>
      </form>
    </section>
  );
}

export default LoginPage;
