import {
	DocsBody,
	DocsDescription,
	DocsPage,
	DocsTitle,
	MarkdownCopyButton,
	PageLastUpdate,
	ViewOptionsPopover,
} from "fumadocs-ui/layouts/docs/page";
import { createRelativeLink } from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { APIPage } from "@/src/docs/components/api-page";
import { JsonLd } from "@/src/docs/components/json-ld";
import { getMDXComponents } from "@/src/docs/components/mdx";
import { withAppPaths } from "@/src/docs/components/mdx/app-link";
import { githubSourceUrl } from "@/src/docs/lib/github";
import { getGithubRepo } from "@/src/docs/lib/github-stars";
import { docsPageJsonLd } from "@/src/docs/lib/json-ld";
import { docsPageTitle } from "@/src/docs/lib/page-title";
import { appName } from "@/src/docs/lib/shared";
import {
	getPageImage,
	getPageMarkdownUrl,
	source,
} from "@/src/docs/lib/source";

export default async function Page(props: PageProps<"/docs/[[...slug]]">) {
	const params = await props.params;
	const page = source.getPage(params.slug);
	if (!page) {
		notFound();
	}

	const MDX = page.data.body;
	const markdownUrl = getPageMarkdownUrl(page).url;
	// "Open in GitHub" only while visitors can open the repository.
	const repo = await getGithubRepo();

	return (
		<DocsPage full={page.data.full} toc={page.data.toc}>
			<JsonLd
				data={docsPageJsonLd({
					description: page.data.description,
					image: getPageImage(page).url,
					lastModified: page.data.lastModified,
					path: page.url,
					title: page.data.title,
				})}
			/>
			<DocsTitle>{page.data.title}</DocsTitle>
			<DocsDescription className="mb-0">
				{page.data.description}
			</DocsDescription>
			<div className="flex flex-row items-center gap-2 border-b pb-6">
				<MarkdownCopyButton markdownUrl={markdownUrl} />
				<ViewOptionsPopover
					githubUrl={repo?.visible ? githubSourceUrl(page.path) : undefined}
					markdownUrl={markdownUrl}
				/>
			</div>
			<DocsBody>
				<MDX
					components={getMDXComponents({
						// the generated API reference pages (api/reference)
						APIPage,
						// links to other pages by relative file path; links to the app
						// open in place
						a: withAppPaths(
							createRelativeLink<{
								page: (typeof source)["$inferPage"];
								meta: (typeof source)["$inferMeta"];
								i18n: undefined;
							}>(source, page)
						),
					})}
				/>
			</DocsBody>
			{page.data.lastModified ? (
				<PageLastUpdate date={page.data.lastModified} />
			) : null}
		</DocsPage>
	);
}

export function generateStaticParams() {
	return source.generateParams();
}

export async function generateMetadata(
	props: PageProps<"/docs/[[...slug]]">
): Promise<Metadata> {
	const params = await props.params;
	const page = source.getPage(params.slug);
	if (!page) {
		notFound();
	}

	const image = getPageImage(page).url;
	const modifiedTime = page.data.lastModified?.toISOString();

	return {
		title: docsPageTitle(page.data.title),
		description: page.data.description,
		openGraph: {
			title: page.data.title,
			description: page.data.description,
			url: page.url,
			siteName: appName,
			type: "article",
			images: [{ url: image, width: 1200, height: 630 }],
			...(modifiedTime ? { modifiedTime } : {}),
		},
		twitter: {
			card: "summary_large_image",
			title: page.data.title,
			description: page.data.description,
			images: [image],
		},
		alternates: {
			canonical: page.url,
			types: { "text/markdown": getPageMarkdownUrl(page).url },
		},
	};
}
