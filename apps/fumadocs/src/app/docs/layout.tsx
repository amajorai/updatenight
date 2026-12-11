import { DocsLayout } from "fumadocs-ui/layouts/docs";

import { GithubLink } from "@/components/github-link";
import { DocsPhoneBar } from "@/components/shell/docs-slots";
import { getGithubStars } from "@/lib/github-stars";
import { baseOptions } from "@/lib/layout.shared";
import { source } from "@/lib/source";

/*
 * Inside the app's shell (app/layout.tsx): the page tree, the article and
 * the table of contents fill the column beside the app's rail. The tree does
 * not fold away, as the app's columns do not; on phones a slim bar opens it.
 */
export default async function Layout({ children }: LayoutProps<"/docs">) {
  const base = baseOptions();
  const stars = await getGithubStars();

  return (
    <DocsLayout
      tree={source.getPageTree()}
      {...base}
      containerProps={{ className: "[--fd-layout-width:100%]" }}
      nav={{
        // The sidebar's top row: the star button, for a public repository.
        children:
          stars === null ? null : (
            <div className="flex flex-1">
              <GithubLink stars={stars} />
            </div>
          ),
      }}
      sidebar={{
        className: "border-e-0 bg-fd-background",
        collapsible: false,
      }}
      slots={{ ...base.slots, header: DocsPhoneBar }}
    >
      {children}
    </DocsLayout>
  );
}
