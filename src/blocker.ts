/** Content script (registered dynamically). Shows an overlay on blocklisted sites. */
import type { Message, Reply } from "./messages.js";

async function run() {
  const message: Message = { type: "is-blocked", hostname: location.hostname };
  const reply = (await chrome.runtime.sendMessage(message)) as Reply<boolean>;
  if (!reply.ok || !reply.value) return;

  const host = document.createElement("div");
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    .overlay { position: fixed; inset: 0; z-index: 2147483647; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: .5rem; text-align: center; color: #fff;
      font: 500 1.5rem system-ui, sans-serif; background: rgba(40, 40, 40, .85); backdrop-filter: blur(10px); }
    p { margin: 0; }
  `;
  const overlay = document.createElement("div");
  overlay.className = "overlay";
  const line1 = document.createElement("p");
  line1.textContent = `${location.hostname} is on your blocklist.`;
  const line2 = document.createElement("p");
  line2.textContent = "Continue working.";
  overlay.append(line1, line2);
  shadow.append(style, overlay);

  const attach = () => {
    document.documentElement.style.overflow = "hidden";
    document.documentElement.append(host);
  };
  if (document.documentElement) attach();
  else document.addEventListener("DOMContentLoaded", attach, { once: true });
}

void run();
