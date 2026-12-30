// Small pieces of the save view: which tab it is about, and the cover,
// thumbnail and directory logo with their fallbacks.

import { useState } from "react";
import type { TabLike } from "@/lib/save-flow";

/** The tab the popup is about. Opened as a tab itself, the last page looked at. */
export async function resolveTargetTab(): Promise<TabLike | null> {
  const own = browser.runtime.getURL("/");
  // Opened as popup.html?tab=<id>: that tab.
  const asked = Number(new URLSearchParams(location.search).get("tab"));
  if (Number.isInteger(asked) && asked > 0) return browser.tabs.get(asked).catch(() => null);
  const [active] = await browser.tabs.query({ active: true, currentWindow: true });
  if (active && !active.url?.startsWith(own)) return active;
  // Opened as a tab (not as the popup): the page the person was last on.
  const tabs = await browser.tabs.query({});
  return (
    tabs
      .filter((t) => !t.url?.startsWith(own))
      .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0] ?? null
  );
}

export function openTab(url: string) {
  void browser.tabs.create({ url });
}

/** Does a field have the focus? Taking it away would send the next letters somewhere else. */
export function isTyping(): boolean {
  return document.activeElement?.matches("input, textarea, select") ?? false;
}

export function savedWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(seconds / 86400), "day");
  return `on ${date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
}

export function Cover({
  cover,
  favicon,
  domain,
  onBroken,
}: {
  cover: string | null;
  favicon: string | null;
  domain: string;
  onBroken: () => void;
}) {
  const [faviconOk, setFaviconOk] = useState(true);
  if (cover) {
    return (
      <div className="sv-cover">
        <img src={cover} alt="" onError={onBroken} />
      </div>
    );
  }
  return (
    <div className="sv-cover sv-cover-plain">
      {favicon && faviconOk ? (
        <span className="sv-cover-logo">
          <img src={favicon} alt="" onError={() => setFaviconOk(false)} />
        </span>
      ) : null}
      <span className="sv-cover-domain">{domain}</span>
    </div>
  );
}

export function Thumb({ cover, favicon, name }: { cover: string | null; favicon: string | null; name: string }) {
  // By address, so a list that changes tries a new picture again.
  const [failed, setFailed] = useState<string[]>([]);
  const src = [cover, favicon].find((address) => address && !failed.includes(address));
  if (!src) {
    return (
      <span className="sv-thumb is-initial" aria-hidden="true">
        {name.trim().charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <span className={`sv-thumb ${src === cover ? "" : "is-logo"}`} aria-hidden="true">
      <img src={src} alt="" onError={() => setFailed((list) => [...list, src])} />
    </span>
  );
}

export function EntryLogo({ src, name }: { src: string | null | undefined; name: string }) {
  const [ok, setOk] = useState(Boolean(src));
  if (!ok || !src) {
    return (
      <span className="sv-entry-logo is-initial" aria-hidden="true">
        {name.trim().charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <span className="sv-entry-logo" aria-hidden="true">
      <img src={src} alt="" onError={() => setOk(false)} />
    </span>
  );
}
