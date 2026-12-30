import { LISTED_MARK, listedTabs, setListedBadge } from "@/lib/page-lookup";
import type { SaveToastMessage } from "@/lib/save-messages";

let badgeTimer: ReturnType<typeof setTimeout> | null = null;

export function relativeTime(iso: string | undefined): string {
  if (!iso) return "";
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return "Saved just now";
  if (minutes < 60) return `Saved ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Saved ${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `Saved ${days} ${days === 1 ? "day" : "days"} ago`;
  return `Saved ${new Date(then).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

const BADGE: Record<SaveToastMessage["phase"], { text: string; colour: string; title: string }> = {
  saving: { text: "…", colour: "#171717", title: "Adding to Saved" },
  saved: { text: "OK", colour: "#171717", title: "Added to Saved" },
  already: { text: "OK", colour: "#171717", title: "Already in Saved" },
  removed: { text: "", colour: "#171717", title: "Removed from Saved" },
  error: { text: "!", colour: "#dc2626", title: "Could not save" },
  "undo-failed": { text: "!", colour: "#dc2626", title: "Undo did not go through" },
  offline: { text: "Off", colour: "#525252", title: "You are offline. Nothing was saved." },
  "signed-out": { text: "!", colour: "#525252", title: "Sign in to save" },
};

/**
 * Is this tab's page marked as listed now? The mark itself tells: the browser
 * takes it off when the tab goes to another page, and it is still there after
 * the browser stopped this background, which forgets everything else.
 */
async function readListedMark(tabId: number) {
  const mark = await browser.action.getBadgeText({ tabId }).catch(() => null);
  if (mark === LISTED_MARK) listedTabs.add(tabId);
  else if (mark === "") listedTabs.delete(tabId);
}

/** When a page will not take the toast (blocked pages, no content script), the action badge says it. */
async function showBadge(tabId: number | null, toast: SaveToastMessage) {
  const badge = BADGE[toast.phase];
  const target = tabId === null ? {} : { tabId };
  try {
    await browser.action.setBadgeBackgroundColor({ ...target, color: badge.colour });
    await browser.action.setBadgeText({ ...target, text: badge.text });
    const detail = toast.detail ? ` ${toast.detail}` : toast.title ? `: ${toast.title}` : "";
    await browser.action.setTitle({ ...target, title: `Update Night. ${badge.title}${detail}` });
  } catch {}
  if (badgeTimer) clearTimeout(badgeTimer);
  badgeTimer = null;
  if (toast.phase !== "saving") {
    badgeTimer = setTimeout(() => {
      if (tabId !== null && listedTabs.has(tabId)) {
        void setListedBadge(tabId, true);
        return;
      }
      void browser.action.setBadgeText({ ...target, text: "" }).catch(() => undefined);
      void browser.action.setTitle({ ...target, title: "Update Night" }).catch(() => undefined);
    }, 4500);
  }
}

/** Draws the toast in the page, or falls back to the badge. Returns how it was shown. */
export async function notify(tabId: number | null, toast: SaveToastMessage): Promise<"toast" | "badge"> {
  if (tabId !== null) {
    await readListedMark(tabId);
    try {
      const res = (await browser.tabs.sendMessage(tabId, toast)) as { shown?: boolean } | undefined;
      if (res?.shown) {
        // A toast replaces any badge left by an earlier blocked save.
        if (!listedTabs.has(tabId)) void browser.action.setBadgeText({ tabId, text: "" }).catch(() => undefined);
        return "toast";
      }
    } catch {}
  }
  await showBadge(tabId, toast);
  return "badge";
}
