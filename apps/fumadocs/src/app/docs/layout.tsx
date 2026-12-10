import { DocsLayout } from "fumadocs-ui/layouts/docs";

import { GithubLink } from "@/components/github-link";
import { getGithubStars } from "@/lib/github-stars";
import { baseOptions } from "@/lib/layout.shared";
import { source } from "@/lib/source";

export default async function Layout({ children }: LayoutProps<"/docs">) {
  const base = baseOptions();
  const stars = await getGithubStars();

  return (
    <DocsLayout
      tree={source.getPageTree()}
      {...base}
      nav={{
        ...base.nav,
        // Beside the title: the sidebar's top row, and the top bar on phones.
        children:
          stars === null ? null : (
            <div className="flex justify-end pe-1.5 max-md:pe-1">
              <GithubLink stars={stars} />
            </div>
          ),
      }}
    >
      {children}
    </DocsLayout>
  );
}
