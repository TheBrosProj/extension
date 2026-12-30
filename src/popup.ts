import * as api from "./api.js";
import { signOut } from "./auth.js";
import { APP_ORIGIN } from "./config.js";
import { getCachedBlocklist, isBlocked, saveBlocklist } from "./blocklist.js";
import type { Message, Reply } from "./messages.js";
import { getBlockerEnabled, getUser, setBlockerEnabled } from "./storage.js";

const app = document.getElementById("app") as HTMLElement;
const BLOCKER_ORIGINS = ["https://*/*", "http://*/*"];

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

async function send<T>(message: Message): Promise<T> {
  const reply = (await chrome.runtime.sendMessage(message)) as Reply<T>;
  if (!reply.ok) throw new Error(reply.error);
  return reply.value;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function link(text: string, path: string) {
  return el("button", { textContent: text, onclick: () => void chrome.tabs.create({ url: APP_ORIGIN + path }) });
}

const httpUrl = (tab: chrome.tabs.Tab | undefined) => (tab?.url && /^https?:/.test(tab.url) ? tab.url : null);

async function selectedText(tabId: number | undefined): Promise<string> {
  if (tabId === undefined) return "";
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => window.getSelection()?.toString() ?? "",
    });
    return String(result?.result ?? "").trim();
  } catch {
    return ""; // restricted page (chrome://, web store, ...)
  }
}

function renderSignedOut(error?: string) {
  const status = el("p", { className: "error", textContent: error ?? "" });
  const button = el("button", {
    textContent: "Sign in with Google",
    onclick: async () => {
      button.disabled = true;
      status.textContent = "";
      try {
        await send({ type: "sign-in" });
        void render();
      } catch (e) {
        button.disabled = false;
        status.textContent = errorText(e, "Sign-in failed");
      }
    },
  });
  app.replaceChildren(el("h2", { textContent: "Notes" }), button, status);
}

const recent = el("ul");

async function renderRecent() {
  try {
    const notes = (await api.listNotes()).slice(0, 5);
    recent.replaceChildren(
      ...(notes.length
        ? notes.map((n) => el("li", {}, el("span", { textContent: n.title, title: n.title })))
        : [el("li", { className: "muted", textContent: "No notes yet" })])
    );
  } catch (e) {
    recent.replaceChildren(el("li", { className: "error", textContent: errorText(e, "Failed to load") }));
  }
}

function renderCapture(pageUrl: string | null, selection: string) {
  const kind = el(
    "select",
    {},
    el("option", { value: "note", textContent: "Note" }),
    el("option", { value: "task", textContent: "Task" })
  );
  const text = el("textarea", { value: selection, placeholder: "Write something..." });
  const status = el("span", { className: "muted" });
  const save = el("button", {
    textContent: "Save",
    onclick: async () => {
      const value = text.value.trim();
      if (!value) return;
      save.disabled = true;
      status.className = "muted";
      status.textContent = "Saving...";
      try {
        if (kind.value === "note") await api.createNote(value, pageUrl);
        else await api.createTask(value.split("\n")[0] ?? value, pageUrl);
        text.value = "";
        status.textContent = "Saved";
        void renderRecent();
      } catch (e) {
        status.className = "error";
        status.textContent = errorText(e, "Failed");
      } finally {
        save.disabled = false;
      }
    },
  });
  return el(
    "section",
    {},
    el("h2", { textContent: "Quick capture" }),
    kind,
    text,
    el("div", { className: "row" }, status, save)
  );
}

async function renderBlocklist(pageUrl: string | null) {
  const section = el("section", {}, el("h2", { textContent: "Site blocklist" }));
  const list = el("ul");
  const input = el("input", { type: "text", placeholder: "example.com" });
  const status = el("p", { className: "error" });
  let domains: string[] = [];

  const draw = () =>
    list.replaceChildren(
      ...domains.map((d) =>
        el(
          "li",
          {},
          el("span", { textContent: d }),
          el("button", { textContent: "Remove", onclick: () => void update(domains.filter((x) => x !== d)) })
        )
      )
    );
  const update = async (next: string[]) => {
    status.textContent = "";
    try {
      domains = await saveBlocklist(next);
      draw();
    } catch (e) {
      status.textContent = errorText(e, "Failed to save");
    }
  };
  const add = (value: string) => {
    const v = value.trim();
    if (v && !domains.includes(v)) void update([...domains, v]);
    input.value = "";
  };

  const enabled = (await getBlockerEnabled()) && (await chrome.permissions.contains({ origins: BLOCKER_ORIGINS }));
  const toggle = el("input", { type: "checkbox", checked: enabled });
  toggle.onchange = async () => {
    status.textContent = "";
    if (toggle.checked) {
      // Must be called directly from the user gesture.
      const granted = await chrome.permissions.request({ origins: BLOCKER_ORIGINS });
      if (!granted) {
        toggle.checked = false;
        status.textContent = "Permission to run on sites was not granted";
        return;
      }
    } else {
      await chrome.permissions.remove({ origins: BLOCKER_ORIGINS });
    }
    await setBlockerEnabled(toggle.checked);
    await send({ type: "sync-blocker" });
  };

  section.append(
    el("label", { className: "row" }, toggle, el("span", { textContent: "Block these sites in this browser" })),
    list,
    el("div", { className: "row" }, input, el("button", { textContent: "Add", onclick: () => add(input.value) })),
    status
  );
  try {
    domains = await getCachedBlocklist();
    draw();
    const host = pageUrl ? new URL(pageUrl).hostname.replace(/^www\./, "") : null;
    if (host && !isBlocked(host, domains)) {
      section.append(el("button", { textContent: `Block ${host}`, onclick: () => add(host) }));
    }
  } catch (e) {
    status.textContent = errorText(e, "Failed to load blocklist");
  }
  return section;
}

async function render() {
  const user = await getUser();
  if (!user) return renderSignedOut();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const pageUrl = httpUrl(tab);
  const selection = await selectedText(tab?.id);
  const blocklist = await renderBlocklist(pageUrl);
  app.replaceChildren(
    el(
      "div",
      { className: "row" },
      el("span", { className: "muted", textContent: user.email }),
      el("button", {
        textContent: "Sign out",
        onclick: async () => {
          await signOut();
          void render();
        },
      })
    ),
    renderCapture(pageUrl, selection),
    el("h2", { textContent: "Recent notes" }),
    recent,
    el("div", { className: "row" }, link("Open notes", "/notes"), link("Open tasks", "/tasks")),
    blocklist
  );
  void renderRecent();
}

void render().catch((e) => renderSignedOut(errorText(e, String(e))));
