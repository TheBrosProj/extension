import { FIREBASE_API_KEY, GOOGLE_OAUTH_CLIENT_ID } from "./config.js";
import * as store from "./storage.js";

export class SignedOutError extends Error {
  constructor() {
    super("Not signed in");
    this.name = "SignedOutError";
  }
}

interface FirebaseSession {
  idToken: string;
  refreshToken: string;
  expiresIn: string;
}

const EXPIRY_MARGIN_MS = 60_000;

async function postJson<T>(url: string, body: BodyInit, contentType: string): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": contentType }, body });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(data.error?.message ?? `Request failed (${response.status})`);
  }
  return (await response.json()) as T;
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const part = jwt.split(".")[1];
  if (!part) throw new Error("Malformed token");
  const binary = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
}

/** Opens Google sign-in and returns a Google ID token (OIDC implicit flow). */
async function getGoogleIdToken(): Promise<string> {
  if (!GOOGLE_OAUTH_CLIENT_ID) throw new Error("GOOGLE_OAUTH_CLIENT_ID is not set in src/config.ts");
  const nonce = crypto.randomUUID();
  const params = new URLSearchParams({
    client_id: GOOGLE_OAUTH_CLIENT_ID,
    response_type: "id_token",
    redirect_uri: chrome.identity.getRedirectURL(),
    scope: "openid email profile",
    nonce,
    prompt: "select_account",
  });
  const redirect = await chrome.identity.launchWebAuthFlow({
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
    interactive: true,
  });
  if (!redirect) throw new Error("Sign-in was cancelled");
  const result = new URLSearchParams(new URL(redirect).hash.slice(1));
  const idToken = result.get("id_token");
  if (!idToken) throw new Error(result.get("error") ?? "Google did not return an ID token");
  if (decodeJwtPayload(idToken).nonce !== nonce) throw new Error("Sign-in nonce mismatch");
  return idToken;
}

async function saveSession(session: FirebaseSession, uid: string, email: string) {
  await store.setUser({ uid, email, refreshToken: session.refreshToken });
  await store.setIdTokenState({
    idToken: session.idToken,
    expiresAt: Date.now() + Number(session.expiresIn) * 1000,
  });
}

/** Interactive sign-in: Google ID token -> Firebase ID token + refresh token. */
export async function signIn(): Promise<store.UserState> {
  const googleIdToken = await getGoogleIdToken();
  const data = await postJson<FirebaseSession & { localId: string; email: string }>(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${FIREBASE_API_KEY}`,
    JSON.stringify({
      postBody: `id_token=${googleIdToken}&providerId=google.com`,
      requestUri: chrome.identity.getRedirectURL(),
      returnSecureToken: true,
    }),
    "application/json"
  );
  await saveSession(data, data.localId, data.email);
  return { uid: data.localId, email: data.email, refreshToken: data.refreshToken };
}

export async function signOut() {
  await store.clearAll();
}

/** Returns a valid Firebase ID token, refreshing it if needed. Throws SignedOutError. */
export async function getIdToken(): Promise<string> {
  const cached = await store.getIdTokenState();
  if (cached && cached.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return cached.idToken;

  const user = await store.getUser();
  if (!user) throw new SignedOutError();
  try {
    const data = await postJson<{ id_token: string; refresh_token: string; expires_in: string }>(
      `https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`,
      new URLSearchParams({ grant_type: "refresh_token", refresh_token: user.refreshToken }),
      "application/x-www-form-urlencoded"
    );
    await saveSession(
      { idToken: data.id_token, refreshToken: data.refresh_token, expiresIn: data.expires_in },
      user.uid,
      user.email
    );
    return data.id_token;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    // Only drop credentials when Firebase says the refresh token is dead, not on network errors.
    if (/TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN/.test(message)) {
      await store.clearAll();
      throw new SignedOutError();
    }
    throw error;
  }
}
