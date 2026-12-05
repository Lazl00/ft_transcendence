// Event sent when the server says the session is missing or expired (HTTP 401).
// App listens for it and sends the player back to the login page.
export const AUTH_LOGOUT_EVENT = 'auth:logout';

// fetch for the API: the session cookie is sent automatically (same origin, httpOnly),
// so the front-end never sees or stores it. A 401 means the player is no longer logged in.
export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status === 401) {
    window.dispatchEvent(new Event(AUTH_LOGOUT_EVENT));
  }
  return response;
}
