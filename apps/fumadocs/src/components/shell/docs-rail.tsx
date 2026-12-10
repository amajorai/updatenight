"use client";

import { useSearchContext } from "fumadocs-ui/contexts/search";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { docsRoute } from "@/lib/shared";
import {
  COMMUNITY_NAV,
  HOME_HREF,
  isActive,
  PRIMARY_NAV,
  RAIL_ACTION,
  RAIL_ASIDE,
  RAIL_ITEM,
  RAIL_LOGO,
  SIGN_IN_HREF,
} from "@/lib/site-nav";
import { NavIcon } from "./icons";

/**
 * The left rail of the docs: the app's rail (logo, the same sections, search,
 * and the sign-in action), with Docs lit as the current section. The app's
 * sections are pages of the app, so they are plain links to it; Docs and
 * Search stay here.
 */
export function DocsRail({ appUrl }: { appUrl: string }) {
  const pathname = usePathname() ?? "/";
  const { setOpenSearch } = useSearchContext();
  const inDocs = isActive(pathname, docsRoute) || pathname === "/";
  const sections = [...PRIMARY_NAV, ...COMMUNITY_NAV];

  return (
    <aside aria-label="Update Night" className={RAIL_ASIDE} data-site-rail="">
      <a
        aria-label="Update Night home"
        className={RAIL_LOGO}
        href={`${appUrl}${HOME_HREF}`}
      >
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
          <a className={RAIL_ITEM} href={`${appUrl}${HOME_HREF}`}>
            <NavIcon
              active={false}
              className="size-6 shrink-0"
              href={HOME_HREF}
            />
            <span className="truncate">Home</span>
          </a>
          {sections.map((item) => (
            <a
              className={RAIL_ITEM}
              href={`${appUrl}${item.href}`}
              key={item.href}
            >
              <NavIcon
                active={false}
                className="size-6 shrink-0"
                href={item.href}
              />
              <span className="truncate">{item.label}</span>
            </a>
          ))}
          <button
            className={RAIL_ITEM}
            onClick={() => setOpenSearch(true)}
            type="button"
          >
            <NavIcon
              active={false}
              className="size-6 shrink-0"
              href="/search"
            />
            Search
          </button>
          <Link
            aria-current={inDocs ? "page" : undefined}
            className={RAIL_ITEM}
            href={docsRoute}
          >
            <NavIcon
              active={inDocs}
              className="size-6 shrink-0"
              href={docsRoute}
            />
            <span className="truncate">Docs</span>
          </Link>
        </nav>
        <div className="mb-auto px-1 pt-4 pb-2">
          <a className={RAIL_ACTION} href={`${appUrl}${SIGN_IN_HREF}`}>
            Sign in
          </a>
        </div>
      </div>
    </aside>
  );
}
