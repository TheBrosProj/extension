import * as api from "./api.js";
import { signIn } from "./auth.js";
import { getCachedBlocklist, isBlocked } from "./blocklist.js";
import type { Message, Reply } from "./messages.js";
import { getBlockerEnabled } from "./storage.js";

const MENU_NOTE = "send-note";
const MENU_TASK = "send-task";
const BLOCKER_ID = "site-blocker";
const BLOCKER_ORIGINS = ["https://*/*", "http://*/*"];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: MENU_NOTE, title: "Send to Notes", contexts: ["selection"] });
  chrome.contextMenus.create({ id: MENU_TASK, title: "Add to Notes tasks", contexts: ["selection"] });
  void syncBlocker();
});
chrome.runtime.onStartup.addListener(() => void syncBlocker());

function flash(text: string, title: string) {
  void chrome.action.setBadgeText({ text });
  void chrome.action.setTitle({ title });
  setTimeout(() => {
    void chrome.action.setBadgeText({ text: "" });
    void chrome.action.setTitle({ title: "Notes" });
  }, 3000);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const text = info.selectionText?.trim();
  if (!text) return;
  const url = info.pageUrl ?? tab?.url ?? null;
  try {
    if (info.menuItemId === MENU_NOTE) await api.createNote(text, url);
    else if (info.menuItemId === MENU_TASK) await api.createTask(text.split("\n")[0] ?? text, url);
    else return;
    flash("OK", "Saved to Notes");
  } catch (error) {
    flash("!", error instanceof Error ? error.message : "Failed");
  }
});

/**
 * The blocker content script runs on all sites, so it is only registered while the user has
 * enabled it AND granted the optional host permission (see popup).
 */
async function syncBlocker() {
  const granted = await chrome.permissions.contains({ origins: BLOCKER_ORIGINS });
  const enabled = (await getBlockerEnabled()) && granted;
  const registered = (await chrome.scripting.getRegisteredContentScripts({ ids: [BLOCKER_ID] })).length > 0;
  if (enabled && !registered) {
    await chrome.scripting.registerContentScripts([
      { id: BLOCKER_ID, matches: BLOCKER_ORIGINS, js: ["blocker.js"], runAt: "document_start" },
    ]);
  } else if (!enabled && registered) {
    await chrome.scripting.unregisterContentScripts({ ids: [BLOCKER_ID] });
  }
}

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  // Only our own extension pages and content scripts may talk to the worker.
  if (sender.id !== chrome.runtime.id) return false;
  const run = async (): Promise<unknown> => {
    switch (message.type) {
      case "sign-in":
        return signIn();
      case "sync-blocker":
        return syncBlocker();
      case "is-blocked":
        return isBlocked(message.hostname, await getCachedBlocklist());
    }
  };
  run().then(
    (value) => sendResponse({ ok: true, value } satisfies Reply<unknown>),
    (error) =>
      sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) } satisfies Reply<never>)
  );
  return true; // async response
});
