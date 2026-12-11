"use client";

import { useSearchContext } from "fumadocs-ui/contexts/search";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  APP_HOME,
  APP_SIGN_IN,
  ONBOARD_AGENT_HREF,
  ONBOARD_AGENT_LABEL,
  RAIL_LINKS,
} from "@/lib/app-links";
import { docsRoute } from "@/lib/shared";
import {
  isActive,
  RAIL_ACTION,
  RAIL_ASIDE,
  RAIL_ICON_BOX,
  RAIL_ITEM,
  RAIL_LOGO,
  RAIL_SECONDARY,
  railIconClass,
  railIconStroke,
} from "@/lib/site-nav";
import { navIcon } from "./icons";

/** The icon of a rail row, in the app's 48px box. */
function RailIcon({ active, path }: { active: boolean; path: string }) {
  const Icon = navIcon(path);
  return (
    <span className={RAIL_ICON_BOX}>
      <Icon
        aria-hidden="true"
        className={railIconClass(active)}
        strokeWidth={railIconStroke(active)}
      />
    </span>
  );
}

/**
 * The left rail of the docs: the app's signed-out rail (logo, the same
 * sections, Search, Docs, Sign in and the agent action), with Docs lit as
 * the current section. The app's sections are pages of the app, so they are
 * plain links to it; Search, Docs and the MCP guide stay here.
 */
export function DocsRail() {
  const pathname = usePathname() ?? "/";
  const { setOpenSearch } = useSearchContext();
  const inDocs = isActive(pathname, docsRoute) || pathname === "/";

  return (
    <aside className={RAIL_ASIDE} data-site-rail="">
      <a aria-label="Update Night home" className={RAIL_LOGO} href={APP_HOME}>
        {/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
        <img
          alt=""
          className="size-8 invert dark:invert-0"
          height={32}
          src="/logo.svg"
          width={32}
        />
      </a>

      <div className="flex min-h-0 w-full flex-1 flex-col items-stretch overflow-y-auto [scrollbar-width:none]">
        <nav
          aria-label="Main navigation"
          className="mt-auto flex flex-col items-stretch gap-0.5 pt-2"
        >
          {RAIL_LINKS.map((item) => (
            <a className={RAIL_ITEM} href={item.href} key={item.path}>
              <RailIcon active={false} path={item.path} />
              <span className="truncate">{item.label}</span>
            </a>
          ))}
          <button
            className={RAIL_ITEM}
            onClick={() => setOpenSearch(true)}
            type="button"
          >
            <RailIcon active={false} path="/search" />
            Search
          </button>
          <Link
            aria-current={inDocs ? "page" : undefined}
            className={RAIL_ITEM}
            href={docsRoute}
          >
            <RailIcon active={inDocs} path={docsRoute} />
            <span className="truncate">Docs</span>
          </Link>
        </nav>
        <div className="mb-auto px-1 pt-4 pb-2">
          <a className={RAIL_ACTION} href={APP_SIGN_IN}>
            Sign in
          </a>
          <Link className={RAIL_SECONDARY} href={ONBOARD_AGENT_HREF}>
            {ONBOARD_AGENT_LABEL}
          </Link>
        </div>
      </div>
    </aside>
  );
}
