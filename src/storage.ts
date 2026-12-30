/** Session storage: short-lived Firebase ID token (cleared when the browser closes). */
export interface IdTokenState {
  idToken: string;
  expiresAt: number; // epoch ms
}

/** Local storage: what is needed to stay signed in across browser restarts. */
export interface UserState {
  uid: string;
  email: string;
  refreshToken: string;
}

export interface BlocklistCache {
  domains: string[];
  fetchedAt: number;
}

export const getIdTokenState = async () =>
  (await chrome.storage.session.get("idToken")).idToken as IdTokenState | undefined;
export const setIdTokenState = (idToken: IdTokenState) => chrome.storage.session.set({ idToken });

export const getUser = async () => (await chrome.storage.local.get("user")).user as UserState | undefined;
export const setUser = (user: UserState) => chrome.storage.local.set({ user });

export const getBlocklistCache = async () =>
  (await chrome.storage.local.get("blocklist")).blocklist as BlocklistCache | undefined;
export const setBlocklistCache = (blocklist: BlocklistCache) => chrome.storage.local.set({ blocklist });

export const getBlockerEnabled = async () =>
  Boolean((await chrome.storage.local.get("blockerEnabled")).blockerEnabled);
export const setBlockerEnabled = (blockerEnabled: boolean) => chrome.storage.local.set({ blockerEnabled });

export async function clearAll() {
  await chrome.storage.session.clear();
  await chrome.storage.local.remove(["user", "blocklist"]);
}
