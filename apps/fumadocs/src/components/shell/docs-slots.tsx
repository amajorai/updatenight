"use client";

import { useSearchContext } from "fumadocs-ui/contexts/search";
import { useDocsLayout } from "fumadocs-ui/layouts/docs";
import { PanelLeft, Search } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";

import { twMerge } from "tailwind-merge";

import { ICON_BUTTON, SEARCH_FIELD } from "./classes";

/*
 * What fumadocs hands both search slots. The small one also gets its button
 * variant (`color`, `size`), which these buttons do not use.
 */
type TriggerProps = Omit<ComponentProps<"button">, "color"> & {
  color?: string | null;
  hideIfDisabled?: boolean;
  size?: string | null;
};

/**
 * The search field of the sidebar, drawn as the app's search (RailSearch in
 * apps/web network-layout.tsx). It opens the docs search.
 */
export function SearchField({
  className,
  color: _color,
  hideIfDisabled,
  size: _size,
  ...props
}: TriggerProps) {
  const { enabled, setOpenSearch } = useSearchContext();
  if (hideIfDisabled && !enabled) return null;
  return (
    <button
      data-search-full=""
      type="button"
      {...props}
      className={twMerge(SEARCH_FIELD, className)}
      onClick={() => setOpenSearch(true)}
    >
      <Search aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">Search docs</span>
    </button>
  );
}

/** The search as a round icon, where there is no room for the field. */
export function SearchIcon({
  className,
  color: _color,
  hideIfDisabled,
  size: _size,
  ...props
}: TriggerProps) {
  const { enabled, setOpenSearch } = useSearchContext();
  if (hideIfDisabled && !enabled) return null;
  return (
    <button
      aria-label="Search docs"
      data-search=""
      type="button"
      {...props}
      className={twMerge(ICON_BUTTON, className)}
      onClick={() => setOpenSearch(true)}
    >
      <Search aria-hidden="true" className="size-5" />
    </button>
  );
}

/**
 * No title in the sidebar: the app's rail beside it names the site. A client
 * component, as the slots cross from the server layouts to fumadocs' client.
 */
export function NoNavTitle() {
  return null;
}

/**
 * The slim bar on top of the docs on phones, for the page tree only: the
 * app's own bar is at the foot. It names the section and opens the tree.
 */
export function DocsPhoneBar(props: ComponentProps<"header">) {
  const { slots } = useDocsLayout();
  const Trigger = slots.sidebar.trigger;
  return (
    <header
      id="nd-subnav"
      {...props}
      className="sticky top-(--fd-docs-row-1) z-30 flex h-(--fd-header-height) items-center gap-2 bg-background/85 ps-4 pe-2 backdrop-blur-md [grid-area:header] max-md:layout:[--fd-header-height:--spacing(14)] md:hidden"
    >
      <Link
        aria-label="Update Night docs"
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full font-semibold text-[17px] text-foreground tracking-[-0.015em] outline-none focus-visible:ring-2 focus-visible:ring-ring"
        href="/docs"
      >
        {/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
        <img
          alt=""
          className="size-6 invert dark:invert-0"
          height={24}
          src="/logo.svg"
          width={24}
        />
        Docs
      </Link>
      <Trigger aria-label="Open the page list" className={ICON_BUTTON}>
        <PanelLeft aria-hidden="true" className="size-5" />
      </Trigger>
    </header>
  );
}
