import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

import {
  NoNavTitle,
  SearchField,
  SearchIcon,
} from "@/components/shell/docs-slots";

/*
 * The docs wear the web app's shell (components/shell, in app/layout.tsx):
 * the app's rail names the site, so fumadocs' own title is left out, and the
 * theme follows the app's choice (app/layout.tsx), so there is no theme
 * switch here. The search triggers are drawn as the app's search field.
 *
 * No `githubUrl` here: it would add GitHub's icon link whether or not a
 * visitor can open the repository. The layouts place the star button
 * themselves (components/github-link.tsx), and only for a public repository.
 */
export function baseOptions(): BaseLayoutProps {
  return {
    slots: {
      navTitle: NoNavTitle,
      searchTrigger: { full: SearchField, sm: SearchIcon },
    },
    themeSwitch: { enabled: false },
  };
}
