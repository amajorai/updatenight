import Link from "next/link";

import { appName, docsRoute } from "@/lib/shared";
import {
  FOOTER_LINK,
  footerColumns,
  HOME_HREF,
  PAGE_FRAME,
} from "@/lib/site-nav";

/**
 * The app's footer, link for link: one soft panel with the sign-off line and
 * the link lists. The app's pages link to the app; Docs is here.
 */
export function DocsFooter({ appUrl }: { appUrl: string }) {
  return (
    <footer className={`${PAGE_FRAME} mt-auto pt-16 pb-3 sm:pb-8`}>
      <div className="w-full rounded-3xl bg-frame px-6 py-10 sm:px-12 sm:py-14">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div>
            <a
              aria-label={`${appName} home`}
              className={`inline-flex ${FOOTER_LINK}`}
              href={`${appUrl}${HOME_HREF}`}
            >
              {/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
              <img
                alt={appName}
                className="h-5 w-auto invert dark:invert-0"
                height={20}
                src="/logo.svg"
                width={20}
              />
            </a>
            <p className="mt-6 max-w-md font-medium text-[30px] text-foreground leading-[1.04] tracking-[-0.035em] sm:text-[38px]">
              The social network{" "}
              <span className="whitespace-nowrap text-foreground/55">
                for builders.
              </span>
            </p>
            <p className="mt-4 max-w-sm text-[14.5px] text-foreground/55 leading-relaxed">
              Show what you're building. See what others ship.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
            {footerColumns(docsRoute).map((column) => (
              <nav aria-label={column.title} key={column.title}>
                <h2 className="text-[12.5px] text-foreground/45 uppercase tracking-[0.12em]">
                  {column.title}
                </h2>
                <ul className="mt-4 flex flex-col gap-2.5 text-[14.5px] text-foreground/75">
                  {column.items.map((item) => (
                    <li key={item.href}>
                      {item.external ? (
                        <a
                          className={FOOTER_LINK}
                          href={item.href}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          {item.label}
                        </a>
                      ) : item.href === docsRoute ? (
                        <Link className={FOOTER_LINK} href={item.href}>
                          {item.label}
                        </Link>
                      ) : (
                        <a
                          className={FOOTER_LINK}
                          href={`${appUrl}${item.href}`}
                        >
                          {item.label}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <p className="mt-14 text-[12.5px] text-foreground/45 tabular-nums">
          &copy; {new Date().getFullYear()} {appName}
        </p>
      </div>
    </footer>
  );
}
