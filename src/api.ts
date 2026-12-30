import { APP_ORIGIN } from "./config.js";
import { getIdToken, SignedOutError } from "./auth.js";
import { getUser } from "./storage.js";

export interface Note {
  id: string;
  title: string;
  content: string;
  source: string | null;
  pinned: boolean;
  updatedAt: string;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getIdToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body) headers.set("Content-Type", "application/json");
  const response = await fetch(`${APP_ORIGIN}${path}`, { ...init, headers });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? `Request failed (${response.status})`);
  }
  return (await response.json()) as T;
}

async function uid(): Promise<string> {
  const user = await getUser();
  if (!user) throw new SignedOutError();
  return user.uid;
}

export async function listNotes(): Promise<Note[]> {
  return (await request<{ notes: Note[] }>("/api/notes")).notes;
}

/** Legacy endpoint: the only note-create route that stores the source URL. */
export async function createNote(details: string, src: string | null): Promise<void> {
  await request(`/api/note/${await uid()}`, {
    method: "POST",
    body: JSON.stringify({ details, src }),
  });
}

export async function createTask(title: string, notes: string | null): Promise<void> {
  await request("/api/tasks", {
    method: "POST",
    body: JSON.stringify({ title: title.slice(0, 300), notes: notes?.slice(0, 10000) ?? null }),
  });
}

export async function getBlocklist(): Promise<string[]> {
  return request<string[]>(`/api/blocklist/${await uid()}`);
}

export async function setBlocklist(blocklist: string[]): Promise<string[]> {
  return request<string[]>(`/api/blocklist/${await uid()}`, {
    method: "PUT",
    body: JSON.stringify({ blocklist }),
  });
}
