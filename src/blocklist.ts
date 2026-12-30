import * as api from "./api.js";
import { getBlocklistCache, setBlocklistCache } from "./storage.js";

const CACHE_TTL_MS = 10 * 60_000;

/** Blocklist from the server, cached briefly so page loads don't each hit the API. */
export async function getCachedBlocklist(): Promise<string[]> {
  const cache = await getBlocklistCache();
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) return cache.domains;
  const domains = await api.getBlocklist();
  await setBlocklistCache({ domains, fetchedAt: Date.now() });
  return domains;
}

export async function saveBlocklist(domains: string[]): Promise<string[]> {
  const saved = await api.setBlocklist(domains);
  await setBlocklistCache({ domains: saved, fetchedAt: Date.now() });
  return saved;
}

export function isBlocked(hostname: string, domains: string[]): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}
