import { describe, expect, it } from "bun:test";

import {
  APP_HOME,
  APP_NEWS,
  APP_SIGN_IN,
  appHref,
  BROWSE_GROUPS,
  FOOTER_LINKS,
  RAIL_LINKS,
} from "./app-links";
import { appUrl, docsRoute } from "./shared";

describe("app links", () => {
  it("sends app paths to the web app", () => {
    expect(appHref("/directory")).toBe(`${appUrl}/directory`);
    expect(APP_HOME).toBe(`${appUrl}/`);
    expect(APP_SIGN_IN).toBe(`${appUrl}/login`);
    expect(APP_NEWS).toBe(`${appUrl}/news`);
  });

  it("keeps other addresses and the docs as they are", () => {
    expect(appHref("https://t.me/updatenight")).toBe(
      "https://t.me/updatenight",
    );
    expect(appHref(docsRoute)).toBe(docsRoute);
  });

  it("lists the app's rail in its order", () => {
    expect(RAIL_LINKS.map((item) => item.label)).toEqual([
      "Home",
      "Directory",
      "News",
      "Projects",
      "People",
      "Challenges",
    ]);
  });

  it("links the footer's Docs entry to this site", () => {
    const docs = FOOTER_LINKS.flatMap((column) => column.items).find(
      (item) => item.label === "Docs",
    );
    expect(docs?.href).toBe(docsRoute);
  });

  it("has no relative app path left anywhere", () => {
    const hrefs = [
      ...RAIL_LINKS,
      ...BROWSE_GROUPS.flatMap((group) => group.items),
      ...FOOTER_LINKS.flatMap((column) => column.items),
    ]
      .map((item) => item.href)
      .filter((href) => !href.startsWith(docsRoute));
    for (const href of hrefs) {
      expect(href).toMatch(/^https?:\/\//);
    }
  });
});
