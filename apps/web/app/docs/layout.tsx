import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { RootProvider } from "fumadocs-ui/provider/next";
import type { Metadata } from "next";

import { GithubLink } from "@/src/docs/components/github-link";
import { DocsPhoneBar } from "@/src/docs/components/shell/docs-slots";
import { getGithubStars } from "@/src/docs/lib/github-stars";
import { baseOptions } from "@/src/docs/lib/layout.shared";
import { appName, docsSearchRoute } from "@/src/docs/lib/shared";
import { source } from "@/src/docs/lib/source";

// Titles read like the app's ("Page | Update Night"), with Docs named.
export const metadata: Metadata = {
	title: {
		default: `${appName} Docs`,
		template: `%s | ${appName} Docs`,
	},
	description:
		"Guides and references for Update Night: the app, the CLI, the MCP server, the API and self-hosting.",
};

/*
 * The docs are pages of the app: the root layout (app/layout.tsx) draws the
 * app's own rail, tab bar and footer around them, with the visitor's session,
 * so a signed-in visitor stays signed in here. The page tree, the article and
 * the table of contents fill the column beside the rail. The tree does not
 * fold away, as the app's columns do not; on phones a slim bar opens it.
 *
 * fumadocs' provider only brings the docs search here: the theme is the
 * app's (app/providers.tsx), so its own theme switch is off, and the search
 * has no shortcut key, so it never takes a key from the app.
 */
export default async function Layout({ children }: LayoutProps<"/docs">) {
	const base = baseOptions();
	const stars = await getGithubStars();

	return (
		<RootProvider
			search={{ hotKey: [], options: { api: docsSearchRoute } }}
			theme={{ enabled: false }}
		>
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
		</RootProvider>
	);
}
