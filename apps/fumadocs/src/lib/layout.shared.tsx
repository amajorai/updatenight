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
      // JSX supported
      title: appName,
    },
  };
}
