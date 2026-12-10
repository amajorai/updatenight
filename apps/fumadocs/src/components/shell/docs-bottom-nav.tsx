"use client";

import { useSearchContext } from "fumadocs-ui/contexts/search";
import { House, LayoutGrid, Newspaper, Search, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { docsRoute } from "@/lib/shared";
import {
  COMMUNITY_NAV,
  DEALS_NAV,
  HOME_HREF,
  type NavItem,
  PRIMARY_NAV,
  PUBLISHERS_NAV,
  SIGN_IN_HREF,
  TAB_HOME,
  TAB_ITEM,
} from "@/lib/site-nav";

const CATALOG_ITEMS: readonly NavItem[] = [
  ...PRIMARY_NAV,
  PUBLISHERS_NAV,
  DEALS_NAV,
];

const MORE_ITEMS: readonly NavItem[] = [
  { label: "AI chat", href: "/ai", description: "Ask about tools and news" },
  { label: "Pricing", href: "/pricing", description: "Update Night Pro" },
];

const SHEET_LINK =
  "flex min-h-12 items-baseline justify-between gap-4 rounded-2xl px-3 py-2.5 text-[17px] text-foreground tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring active:bg-frame aria-[current=page]:bg-frame aria-[current=page]:font-semibold";

function SheetLinks({
  appUrl,
  items,
  title,
}: {
  appUrl: string;
  items: readonly NavItem[];
  title: string;
}) {
  return (
    <section className="pt-4 first:pt-0">
      <h3 className="px-3 pb-1 text-[13px] text-foreground/45">{title}</h3>
      {items.map((item) => (
        <a
          className={SHEET_LINK}
          href={`${appUrl}${item.href}`}
          key={item.href}
        >
          {item.label}
          {item.description && (
            <span className="min-w-0 truncate font-normal text-[13.5px] text-foreground/45 tracking-normal">
              {item.description}
            </span>
          )}
        </a>
      ))}
    </section>
  );
}

/**
 * The Browse tab: a sheet from the foot of the screen with every section of
 * the app, and the docs. A native dialog gives it the focus trap, the Escape
 * key and the backdrop.
 */
function BrowseSheet({ appUrl }: { appUrl: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();

  // biome-ignore lint/correctness/useExhaustiveDependencies: closes when the page changes, whatever it is
  useEffect(() => {
    dialog.current?.close();
  }, [pathname]);

  return (
    <>
      <button
        aria-haspopup="dialog"
        className={TAB_ITEM}
        onClick={() => dialog.current?.showModal()}
        type="button"
      >
        <LayoutGrid aria-hidden="true" className="size-5" />
        <span className="font-medium text-[10px]">Browse</span>
      </button>
      <dialog
        aria-labelledby="browse-title"
        className="m-0 mt-auto max-h-[85svh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-popover p-0 text-popover-foreground shadow-lg backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
        ref={dialog}
        style={{ paddingBottom: "max(20px, env(safe-area-inset-bottom))" }}
      >
        <div className="px-6 pt-6 pb-3">
          <h2 className="font-semibold text-[19px]" id="browse-title">
            Browse
          </h2>
          <p className="text-[14px] text-muted-foreground">
            The directory, the community and the rest of Update Night.
          </p>
        </div>
        <nav aria-label="Browse" className="px-3">
          <SheetLinks appUrl={appUrl} items={CATALOG_ITEMS} title="Catalog" />
          <SheetLinks appUrl={appUrl} items={COMMUNITY_NAV} title="Community" />
          <SheetLinks appUrl={appUrl} items={MORE_ITEMS} title="More" />
          <section className="pt-4">
            <h3 className="px-3 pb-1 text-[13px] text-foreground/45">Docs</h3>
            <Link aria-current="page" className={SHEET_LINK} href={docsRoute}>
              Documentation
              <span className="min-w-0 truncate font-normal text-[13.5px] text-foreground/45 tracking-normal">
                Guides and the API
              </span>
            </Link>
          </section>
        </nav>
      </dialog>
    </>
  );
}

/**
 * The tab bar of phones (under 1024px, like the app's): Browse, News, a
 * raised round Home button that opens the app, Search and Sign in. It floats
 * over the page, which fades out under it.
 */
export function DocsBottomNav({ appUrl }: { appUrl: string }) {
  const { setOpenSearch } = useSearchContext();

  return (
    <nav
      aria-label="Mobile navigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 lg:hidden"
    >
      <div
        aria-hidden="true"
        className="absolute inset-x-0 -top-8 bottom-0 bg-[linear-gradient(to_top,var(--background)_62%,transparent)]"
      />
      <div
        className="pointer-events-auto relative mx-auto grid max-w-xl grid-cols-5 items-center px-4 pt-3"
        style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom))" }}
      >
        <BrowseSheet appUrl={appUrl} />
        <a className={TAB_ITEM} href={`${appUrl}/news`}>
          <Newspaper aria-hidden="true" className="size-5" />
          <span className="font-medium text-[10px]">News</span>
        </a>

        {/* Room for the raised Home button. */}
        <div aria-hidden="true" />

        <button
          className={TAB_ITEM}
          onClick={() => setOpenSearch(true)}
          type="button"
        >
          <Search aria-hidden="true" className="size-5" />
          <span className="font-medium text-[10px]">Search</span>
        </button>
        <a className={TAB_ITEM} href={`${appUrl}${SIGN_IN_HREF}`}>
          <User aria-hidden="true" className="size-5" />
          <span className="font-medium text-[10px]">Sign in</span>
        </a>

        <a
          aria-label="Home"
          className={TAB_HOME}
          href={`${appUrl}${HOME_HREF}`}
        >
          <House aria-hidden="true" className="size-6" />
        </a>
      </div>
    </nav>
  );
}
