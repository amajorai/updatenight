/*
 * The web app's navigation, as the docs link to it. The lists come from the
 * app's own nav file (packages/ui/src/lib/site-nav.ts, through ./site-nav),
 * so a section the app adds, renames or moves shows up here too. Docs pages
 * live on another host, so every app path becomes an address on appUrl.
 */
import { appUrl, docsRoute } from "./shared";
import {
  COMMUNITY_NAV,
  DEALS_NAV,
  footerColumns,
  HOME_HREF,
  type NavItem,
  PRIMARY_NAV,
  PUBLISHERS_NAV,
  SIGN_IN_HREF,
} from "./site-nav";

const ABSOLUTE = /^[a-z][a-z\d+.-]*:/i;

/**
 * Where a link of the app's nav goes from the docs: the docs link stays on
 * this site, any other address (Telegram) stays as it is, and an app path
 * becomes an address on the app.
 */
export function appHref(href: string): string {
  if (href === docsRoute || ABSOLUTE.test(href)) {
    return href;
  }
  return `${appUrl}${href}`;
}

export interface AppLink {
  description?: string;
  href: string;
  label: string;
}

function link(item: NavItem): AppLink {
  return {
    description: item.description,
    href: appHref(item.href),
    label: item.label,
  };
}

/** The app's home feed: the logo, the Home row of the rail and the round tab. */
export const APP_HOME = appHref(HOME_HREF);

/** Where the signed-out rail and tab bar of the app send "Sign in". */
export const APP_SIGN_IN = appHref(SIGN_IN_HREF);

/**
 * The app's second action under Sign in opens its agent setup dialog; here
 * it opens the MCP guide, which walks through the same setup.
 */
export const ONBOARD_AGENT_LABEL = "Onboard your agent";
export const ONBOARD_AGENT_HREF = `${docsRoute}/mcp`;

/** The News tab of the phone bar. */
export const APP_NEWS = appHref("/news");

/**
 * The rail's rows before Search, in the app's order: Home, the hub, the
 * community. `path` is the app path, which picks the row's icon.
 */
export const RAIL_LINKS: readonly (AppLink & { path: string })[] = [
  { label: "Home", href: HOME_HREF },
  ...PRIMARY_NAV,
  ...COMMUNITY_NAV,
].map((item) => ({ ...link(item), path: item.href }));

/** The Browse sheet of the phone bar, in the app's three groups. */
export const BROWSE_GROUPS: readonly {
  items: readonly AppLink[];
  title: string;
}[] = [
  {
    title: "Catalog",
    items: [...PRIMARY_NAV, PUBLISHERS_NAV, DEALS_NAV].map(link),
  },
  { title: "Community", items: COMMUNITY_NAV.map(link) },
  {
    title: "More",
    items: [
      {
        label: "AI chat",
        href: appHref("/ai"),
        description: "Ask about tools and news",
      },
      {
        label: "Stack",
        href: appHref("/cart"),
        description: "The tools you picked",
      },
      {
        label: "Pricing",
        href: appHref("/pricing"),
        description: "Update Night Pro",
      },
      { label: "Docs", href: docsRoute, description: "Guides and the API" },
      {
        label: ONBOARD_AGENT_LABEL,
        href: ONBOARD_AGENT_HREF,
        description: "MCP for your AI agent",
      },
    ],
  },
];

/** The footer's link lists: the app's own, with Docs on this site. */
export const FOOTER_LINKS: readonly {
  items: readonly (AppLink & { external: boolean })[];
  title: string;
}[] = footerColumns(docsRoute).map((column) => ({
  title: column.title,
  items: column.items.map((item) => ({
    ...link(item),
    external: Boolean(item.external),
  })),
}));
