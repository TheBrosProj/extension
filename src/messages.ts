export type Message =
  | { type: "sign-in" }
  | { type: "sync-blocker" }
  | { type: "is-blocked"; hostname: string };

export type Reply<T> = { ok: true; value: T } | { ok: false; error: string };
