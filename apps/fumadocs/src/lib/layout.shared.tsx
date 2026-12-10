import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

import { appName } from "./shared";

/*
 * No `githubUrl` here: it would add GitHub's icon link whether or not a
 * visitor can open the repository. The layouts place the star button
 * themselves (components/github-link.tsx), and only for a public repository.
 */
export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      // The sidebar's top row and the top bar below 768px. The logo shows
      // only where the rail (from 1024px) does not already carry it.
      title: (
        <>
          {/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
          <img
            alt={appName}
            className="size-5 invert lg:hidden dark:invert-0"
            height={20}
            src="/logo.svg"
            width={20}
          />
          <span>Docs</span>
        </>
      ),
    },
  };
}
