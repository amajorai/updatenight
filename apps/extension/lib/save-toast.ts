// The small confirmation drawn in the page after a save from the right-click
// menu or the keyboard shortcut. It lives in a shadow root so the page's
// styles cannot reach it, and it uses the site's tokens and Geist.

import { iconSvg } from "./icons";
import { type SaveToastMessage, TOAST_HEADINGS, type ToastActionMessage } from "./save-messages";

const HOST_ID = "un-save-toast-host";
const FONT_FAMILY = "UN Geist";
let fontRequested = false;
let dismissTimer: ReturnType<typeof setTimeout> | null = null;
let current: SaveToastMessage | null = null;

const STYLE = `
:host { all: initial; }
.toast {
  --background: oklch(1 0 0);
  --foreground: oklch(0.145 0 0);
  --popover: oklch(1 0 0);
  --primary: oklch(0.205 0 0);
  --primary-foreground: oklch(0.985 0 0);
  --muted: oklch(0.97 0 0);
  --muted-foreground: oklch(0.5 0 0);
  --destructive: oklch(0.577 0.245 27.325);
  --ring: oklch(0.708 0 0);
  --fill: color-mix(in oklch, var(--foreground) 5%, transparent);
  --fill-strong: color-mix(in oklch, var(--foreground) 9%, transparent);
  --soft: color-mix(in oklch, var(--foreground) 62%, transparent);
  box-sizing: border-box;
  width: 340px;
  max-width: calc(100vw - 24px);
  display: grid;
  grid-template-columns: 40px 1fr 28px;
  gap: 4px 12px;
  padding: 12px 10px 12px 12px;
  border-radius: 16px;
  background: var(--popover);
  color: var(--foreground);
  font-family: "${FONT_FAMILY}", "Geist", ui-sans-serif, system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.4;
  -webkit-font-smoothing: antialiased;
  box-shadow: 0 10px 30px -6px rgb(0 0 0 / 0.18), 0 2px 6px rgb(0 0 0 / 0.08);
  animation: rise 0.18s ease-out;
  text-align: left;
}
@media (prefers-color-scheme: dark) {
  .toast {
    --background: oklch(0.145 0 0);
    --foreground: oklch(0.985 0 0);
    --popover: oklch(0.205 0 0);
    --primary: oklch(0.922 0 0);
    --primary-foreground: oklch(0.205 0 0);
    --muted: oklch(0.269 0 0);
    --muted-foreground: oklch(0.708 0 0);
    --destructive: oklch(0.704 0.191 22.216);
    --ring: oklch(0.556 0 0);
    --fill: color-mix(in oklch, var(--foreground) 7%, transparent);
    --fill-strong: color-mix(in oklch, var(--foreground) 12%, transparent);
    box-shadow: 0 10px 30px -6px rgb(0 0 0 / 0.6), 0 2px 6px rgb(0 0 0 / 0.4);
  }
}
@keyframes rise { from { opacity: 0; transform: translateY(-6px); } }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .toast { animation: none; } }
* { box-sizing: border-box; margin: 0; padding: 0; }
.thumb {
  grid-row: 1 / span 2;
  width: 40px; height: 40px;
  border-radius: 10px;
  overflow: hidden;
  display: grid; place-items: center;
  background: var(--muted);
  color: var(--muted-foreground);
}
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.thumb.logo { background: #fff; }
.thumb.logo img { width: 24px; height: 24px; object-fit: contain; }
.thumb.state-error { background: color-mix(in oklch, var(--destructive) 12%, transparent); color: var(--destructive); }
.thumb.state-plain { background: var(--fill-strong); color: var(--foreground); }
.spinner {
  width: 16px; height: 16px; border-radius: 50%;
  border: 2px solid var(--fill-strong); border-top-color: var(--foreground);
  animation: spin 0.7s linear infinite;
}
.head { min-width: 0; align-self: center; }
.heading { font-weight: 600; font-size: 13.5px; letter-spacing: -0.01em; }
.heading.error { color: var(--destructive); }
.sub { color: var(--muted-foreground); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.detail { color: var(--soft); font-size: 12px; white-space: normal; }
.close {
  grid-column: 3; grid-row: 1;
  width: 28px; height: 28px;
  display: grid; place-items: center;
  border: none; border-radius: 999px;
  background: none; color: var(--muted-foreground);
  cursor: pointer;
}
.close:hover { background: var(--fill); color: var(--foreground); }
.quote {
  grid-column: 2 / span 2;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--fill);
  color: var(--soft);
  font-size: 12px;
}
/* The padding is around the clamped text: on it, the next line shows. */
.quote p { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.actions {
  grid-column: 2 / span 2;
  display: flex; align-items: center; gap: 6px;
  margin-top: 6px;
}
.btn {
  display: inline-flex; align-items: center; gap: 5px;
  height: 30px; padding: 0 12px;
  border: none; border-radius: 999px;
  font: inherit; font-size: 12.5px; font-weight: 500;
  cursor: pointer; white-space: nowrap;
}
.btn.primary { background: var(--primary); color: var(--primary-foreground); }
.btn.secondary { background: var(--fill-strong); color: var(--foreground); }
.btn:hover { opacity: 0.88; }
.private {
  margin-left: auto;
  display: inline-flex; align-items: center; gap: 4px;
  color: var(--muted-foreground); font-size: 11.5px;
}
button:focus-visible { outline: 2px solid color-mix(in oklch, var(--ring) 70%, transparent); outline-offset: 2px; }
svg { flex-shrink: 0; }
`;

function ensureFont() {
  if (fontRequested) return;
  fontRequested = true;
  try {
    const url = browser.runtime.getURL("/fonts/Geist-Variable.woff2");
    const face = new FontFace(FONT_FAMILY, `url("${url}") format("woff2")`, { weight: "100 900" });
    document.fonts.add(face);
    void face.load().catch(() => undefined);
  } catch {}
}

function send(message: ToastActionMessage): Promise<unknown> {
  return browser.runtime.sendMessage(message).catch(() => undefined);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label: string, kind: "primary" | "secondary", icon: string | null, onClick: () => void) {
  const b = el("button", `btn ${kind}`);
  b.type = "button";
  if (icon) b.insertAdjacentHTML("beforeend", icon);
  b.append(label);
  b.addEventListener("click", onClick);
  return b;
}

function getRoot(): { host: HTMLElement; root: ShadowRoot } {
  let host = document.getElementById(HOST_ID);
  if (!host) {
    host = document.createElement("div");
    host.id = HOST_ID;
    Object.assign(host.style, {
      position: "fixed",
      top: "12px",
      right: "12px",
      zIndex: "2147483647",
      display: "block",
    });
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = STYLE;
    root.append(style);
    // On <html>, not <body>: sites that swap the body on soft navigation
    // (GitHub's Turbo, for one) would take the toast with it.
    document.documentElement.append(host);
    keepAttached(host);
  }
  return { host, root: host.shadowRoot as ShadowRoot };
}

let watcher: MutationObserver | null = null;

/** Puts the toast back if the page removes it while it is still meant to show. */
function keepAttached(host: HTMLElement) {
  watcher?.disconnect();
  watcher = new MutationObserver(() => {
    if (current && !host.isConnected) document.documentElement.append(host);
  });
  watcher.observe(document.documentElement, { childList: true });
}

export function hideSaveToast() {
  if (dismissTimer) clearTimeout(dismissTimer);
  dismissTimer = null;
  current = null;
  watcher?.disconnect();
  watcher = null;
  document.getElementById(HOST_ID)?.remove();
}

function scheduleDismiss(ms: number, card: HTMLElement) {
  if (dismissTimer) clearTimeout(dismissTimer);
  let left = ms;
  let started = Date.now();
  const arm = () => {
    started = Date.now();
    dismissTimer = setTimeout(hideSaveToast, left);
  };
  const pause = () => {
    if (dismissTimer) clearTimeout(dismissTimer);
    dismissTimer = null;
    left = Math.max(1500, left - (Date.now() - started));
  };
  card.addEventListener("mouseenter", pause);
  card.addEventListener("focusin", pause);
  card.addEventListener("mouseleave", () => {
    if (!card.contains(card.ownerDocument.activeElement) && !card.matches(":focus-within")) arm();
  });
  card.addEventListener("focusout", (e) => {
    if (!card.contains(e.relatedTarget as Node | null)) arm();
  });
  arm();
}

function thumbFor(msg: SaveToastMessage): HTMLElement {
  const thumb = el("div", "thumb");
  thumb.setAttribute("aria-hidden", "true");
  if (msg.phase === "saving") {
    thumb.classList.add("state-plain");
    thumb.append(el("span", "spinner"));
    return thumb;
  }
  if (msg.phase === "error" || msg.phase === "undo-failed") {
    thumb.classList.add("state-error");
    thumb.innerHTML = iconSvg("alert", 18);
    return thumb;
  }
  if (msg.phase === "offline") {
    thumb.classList.add("state-plain");
    thumb.innerHTML = iconSvg("wifiOff", 18);
    return thumb;
  }
  if (msg.phase === "signed-out") {
    thumb.classList.add("state-plain");
    thumb.innerHTML = iconSvg("lock", 18);
    return thumb;
  }
  if (msg.phase === "removed") {
    thumb.classList.add("state-plain");
    thumb.innerHTML = iconSvg("undo", 18);
    return thumb;
  }
  const src = msg.thumb ?? msg.favicon ?? null;
  if (msg.kind === "selection" && !msg.thumb) {
    thumb.classList.add("state-plain");
    thumb.innerHTML = iconSvg("quote", 16);
    return thumb;
  }
  if (src) {
    if (!msg.thumb) thumb.classList.add("logo");
    const img = el("img");
    img.alt = "";
    img.src = src;
    img.addEventListener("error", () => {
      img.remove();
      thumb.classList.remove("logo");
      thumb.classList.add("state-plain");
      thumb.innerHTML = iconSvg(msg.kind === "image" ? "image" : msg.kind === "link" ? "link" : "check", 18);
    });
    thumb.append(img);
  } else {
    thumb.classList.add("state-plain");
    thumb.innerHTML = iconSvg("check", 18);
  }
  return thumb;
}

/** Draws (or redraws) the toast for one save. */
export function showSaveToast(msg: SaveToastMessage) {
  ensureFont();
  current = msg;
  const { root } = getRoot();
  root.querySelector(".toast")?.remove();

  const isProblem = msg.phase === "error" || msg.phase === "undo-failed";
  const card = el("div", "toast");
  card.setAttribute("role", isProblem ? "alert" : "status");
  card.setAttribute("aria-live", isProblem ? "assertive" : "polite");
  card.dataset.phase = msg.phase;
  card.dataset.kind = msg.kind;

  const headings: Record<SaveToastMessage["phase"], string> = {
    saving: "Adding to Saved",
    saved: TOAST_HEADINGS[msg.kind],
    already: msg.added ? "Added to your earlier save" : "Already in Saved",
    error: "Could not save",
    offline: "You are offline",
    "signed-out": "Sign in to save",
    removed: "Removed from Saved",
    "undo-failed": "Undo did not go through",
  };

  const head = el("div", "head");
  head.append(el("p", `heading${isProblem ? " error" : ""}`, headings[msg.phase]));
  const subText =
    msg.phase === "error" || msg.phase === "offline" || msg.phase === "signed-out" || msg.phase === "undo-failed"
      ? msg.detail ?? ""
      : msg.phase === "already"
        ? [msg.detail, msg.folderName].filter(Boolean).join(", ")
        : msg.phase === "removed"
          ? "Nothing was kept."
          : msg.title;
  if (subText) {
    head.append(el("p", isProblem || msg.phase === "offline" || msg.phase === "signed-out" ? "detail" : "sub", subText));
  }

  const close = el("button", "close");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.innerHTML = iconSvg("x", 15);
  close.addEventListener("click", hideSaveToast);

  card.append(thumbFor(msg), head, close);

  if (msg.kind === "selection" && msg.quote && (msg.phase === "saved" || msg.phase === "saving")) {
    const quote = el("div", "quote");
    quote.append(el("p", undefined, msg.quote));
    card.append(quote);
  }

  const actions = el("div", "actions");
  const openLibrary = () => {
    void send({ type: "UN_TOAST_OPEN_LIBRARY" });
    hideSaveToast();
  };
  if (msg.phase === "saved" && msg.itemId) {
    const itemId = msg.itemId;
    actions.append(
      button("Undo", "secondary", iconSvg("undo", 13), async () => {
        const res = (await send({ type: "UN_TOAST_UNDO", requestId: msg.requestId, itemId })) as
          | { ok?: boolean; detail?: string }
          | undefined;
        if (current?.requestId !== msg.requestId) return;
        showSaveToast(
          res?.ok
            ? { ...msg, phase: "removed" }
            : { ...msg, phase: "undo-failed", detail: res?.detail ?? "It is still in Saved." }
        );
      }),
      button("Open in Saved", "primary", null, openLibrary)
    );
  } else if (msg.phase === "already" || msg.phase === "undo-failed") {
    actions.append(button("Open in Saved", "primary", null, openLibrary));
  } else if ((msg.phase === "error" && msg.canRetry !== false) || msg.phase === "offline") {
    actions.append(
      button("Retry", "primary", iconSvg("retry", 13), () => {
        void send({ type: "UN_TOAST_RETRY", requestId: msg.requestId });
      })
    );
  } else if (msg.phase === "signed-out") {
    actions.append(
      button("Sign in", "primary", null, () => {
        void send({ type: "UN_TOAST_SIGN_IN" });
        hideSaveToast();
      })
    );
  }
  if (actions.childElementCount > 0 || msg.phase === "saving") {
    const mark = el("span", "private");
    mark.insertAdjacentHTML("beforeend", iconSvg("lock", 12));
    mark.append("Private");
    actions.append(mark);
    card.append(actions);
  }

  card.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      hideSaveToast();
    }
  });

  root.append(card);

  if (msg.phase === "saved" || msg.phase === "already") scheduleDismiss(8000, card);
  else if (msg.phase === "removed") scheduleDismiss(3000, card);
  else if (dismissTimer) {
    clearTimeout(dismissTimer);
    dismissTimer = null;
  }
}
