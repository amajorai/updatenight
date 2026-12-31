// The small "On Update Night" hint at a link to a listed tool. Drawn in the
// page by the content script, only while link hints are on in the options.

import { escapeCatalogText } from "./catalog";

/** The hint on the screen: there is one pointer, so never more than one. */
let open: { hint: HTMLElement; link: HTMLElement } | null = null;

function closeHint() {
  document.removeEventListener("mouseover", onPointerOver, true);
  open?.hint.remove();
  open = null;
}

/**
 * A page can take the link away under the pointer, as a click does on a site
 * that changes pages without a page load. The link then never hears that the
 * pointer left, but what is under the pointer now does hear it came.
 */
function onPointerOver(event: Event) {
  if (open && !(open.link.isConnected && open.link.contains(event.target as Node | null))) closeHint();
}

/** Shows what a listed link is while the pointer is on it. */
export function attachLinkHint(a: HTMLAnchorElement, entry: { name: string; tagline?: string | null }) {
  a.addEventListener("mouseenter", () => {
    closeHint();
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const muted = dark ? "#a1a1a1" : "#737373";
    const tooltip = document.createElement("div");
    tooltip.innerHTML = `
      <div style="font-size:11px;font-weight:500;color:${muted};margin-bottom:2px;">On Update Night</div>
      <div style="font-size:13px;font-weight:600;">${escapeCatalogText(entry.name)}</div>
      <div style="font-size:12px;color:${muted};margin-top:2px;">${escapeCatalogText(entry.tagline ?? "")}</div>
    `;
    Object.assign(tooltip.style, {
      position: "fixed",
      zIndex: "2147483647",
      background: dark ? "#262626" : "#ffffff",
      color: dark ? "#fafafa" : "#171717",
      border: `1px solid ${dark ? "rgba(255,255,255,0.1)" : "#e5e5e5"}`,
      borderRadius: "12px",
      padding: "10px 12px",
      boxShadow: "0 10px 30px -6px rgba(0,0,0,0.18), 0 2px 6px rgba(0,0,0,0.08)",
      font: "13px/1.4 ui-sans-serif, system-ui, sans-serif",
      textAlign: "left",
      maxWidth: "280px",
      pointerEvents: "none",
    });

    document.body.appendChild(tooltip);
    open = { hint: tooltip, link: a };
    document.addEventListener("mouseover", onPointerOver, true);

    const rect = a.getBoundingClientRect();
    const tw = tooltip.offsetWidth;
    let left = rect.left + rect.width / 2 - tw / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tw - 8));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${rect.bottom + 6}px`;
  });

  a.addEventListener("mouseleave", closeHint);
  a.addEventListener("click", closeHint);
}
