"use client";

import { useSearchContext } from "fumadocs-ui/contexts/search";
import { House, LayoutGrid, type LucideIcon, Search, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  APP_HOME,
  APP_NEWS,
  APP_SIGN_IN,
  type AppLink,
  BROWSE_GROUPS,
} from "@/lib/app-links";
import { docsRoute } from "@/lib/shared";
import { isActive, TAB_HOME, TAB_ITEM } from "@/lib/site-nav";
import { navIcon } from "./icons";

const SHEET_ROW =
  "flex min-h-12 w-full items-baseline justify-between gap-4 rounded-2xl px-3 py-2.5 text-left text-[17px] text-foreground tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring active:bg-frame aria-[current=page]:bg-frame aria-[current=page]:font-semibold";
const SHEET_ROW_NOTE =
  "min-w-0 truncate font-normal text-[13.5px] text-foreground/45 tracking-normal";

/** A tab's icon, as the app draws it: 24px, stroke 1.8, 2.4 when current. */
function TabIcon({
  active,
  icon: Icon,
}: {
  active: boolean;
  icon: LucideIcon;
}) {
  return (
    <Icon
      aria-hidden="true"
      className="size-6"
      strokeWidth={active ? 2.4 : 1.8}
    />
  );
}

function SheetRow({ inDocs, item }: { inDocs: boolean; item: AppLink }) {
  const children = (
    <>
      {item.label}
      {item.description && (
        <span className={SHEET_ROW_NOTE}>{item.description}</span>
      )}
    </>
  );
  if (item.href.startsWith(docsRoute)) {
    return (
      <Link
        aria-current={inDocs && item.href === docsRoute ? "page" : undefined}
        className={SHEET_ROW}
        href={item.href}
      >
        {children}
      </Link>
    );
  }
  return (
    <a className={SHEET_ROW} href={item.href}>
      {children}
    </a>
  );
}

/**
 * The Browse tab: a sheet from the foot of the screen with every section of
 * the app, as the app's, and the docs. A native dialog gives it the focus
 * trap, the Escape key and the backdrop.
 */
function BrowseSheet({ inDocs }: { inDocs: boolean }) {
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
        data-active={inDocs}
        onClick={() => dialog.current?.showModal()}
        type="button"
      >
        <TabIcon active={inDocs} icon={LayoutGrid} />
        <span className="font-medium text-[10px]">Browse</span>
      </button>
      <dialog
        aria-labelledby="browse-title"
        className="mx-2 mt-auto mb-[calc(0.5rem+env(safe-area-inset-bottom))] max-h-[85svh] w-[calc(100%-1rem)] max-w-none overflow-y-auto rounded-3xl border bg-popover p-0 pb-5 text-popover-foreground shadow-lg backdrop:bg-black/50 sm:mx-3 sm:mb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:w-[calc(100%-1.5rem)]"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
        ref={dialog}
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
          {BROWSE_GROUPS.map((group) => (
            <section className="pt-4 first:pt-0" key={group.title}>
              <h3 className="px-3 pb-1 text-[13px] text-foreground/45">
                {group.title}
              </h3>
              {group.items.map((item) => (
                <SheetRow inDocs={inDocs} item={item} key={item.href} />
              ))}
            </section>
          ))}
        </nav>
      </dialog>
    </>
  );
}

/**
 * The tab bar of phones (under 1024px, like the app's): Browse, News, a
 * raised round Home button that opens the app, Search and Sign in. It floats
 * over the page, which fades out under it. The docs are a Browse section,
 * so Browse is lit here.
 */
export function DocsBottomNav() {
  const { setOpenSearch } = useSearchContext();
  const pathname = usePathname() ?? "/";
  const inDocs = isActive(pathname, docsRoute) || pathname === "/";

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
        <BrowseSheet inDocs={inDocs} />
        <a className={TAB_ITEM} href={APP_NEWS}>
          <TabIcon active={false} icon={navIcon("/news")} />
          <span className="font-medium text-[10px]">News</span>
        </a>

        {/* Room for the raised Home button. */}
        <div aria-hidden="true" />

        <button
          className={TAB_ITEM}
          onClick={() => setOpenSearch(true)}
          type="button"
        >
          <TabIcon active={false} icon={Search} />
          <span className="font-medium text-[10px]">Search</span>
        </button>
        <a className={TAB_ITEM} href={APP_SIGN_IN}>
          <TabIcon active={false} icon={User} />
          <span className="font-medium text-[10px]">Sign in</span>
        </a>

        <a aria-label="Home" className={TAB_HOME} href={APP_HOME}>
          <House aria-hidden="true" className="size-6" strokeWidth={2} />
        </a>
      </div>
    </nav>
  );
}
