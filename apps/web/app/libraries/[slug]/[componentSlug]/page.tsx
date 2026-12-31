import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowLeft, Code2, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ItemReplies } from "@/src/components/community/thread/item-replies";
import { ComponentPreview } from "@/src/components/component-preview";
import { JsonLd } from "@/src/components/json-ld";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { SavePopover } from "@/src/components/save-popover";
import { PageShare } from "@/src/components/share/page-share";
import { SidePanelButton } from "@/src/components/shell/side-panel-button";
import {
	fetchComponentLibrary,
	fetchComponentPage,
} from "@/src/lib/component-library-data";
import { breadcrumbJsonLd, entryJsonLd } from "@/src/lib/json-ld";
import { kindListingPath } from "@/src/lib/kind-path";
import { outboundRel } from "@/src/lib/seo/links";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

/** Source and Docs on the soft card: a filled pill, no outline. */
const SOFT_BUTTON = cn(
	buttonVariants({ variant: "ghost", size: "sm" }),
	"bg-background hover:bg-background/70"
);

function appendRef(url: string): string {
	try {
		const parsed = new URL(url);
		parsed.searchParams.set("ref", "updatenight");
		return parsed.toString();
	} catch {
		return url;
	}
}

export async function generateMetadata({
	params,
}: {
	params: Promise<{ slug: string; componentSlug: string }>;
}): Promise<Metadata> {
	const { slug, componentSlug } = await params;
	const component = await fetchComponentPage(slug, componentSlug);
	if (!component) {
		return NOT_FOUND_METADATA;
	}

	const canonical = `/libraries/${encodeURIComponent(slug)}/${encodeURIComponent(componentSlug)}`;
	const image = `/og/component/${encodeURIComponent(slug)}/${encodeURIComponent(componentSlug)}`;
	return {
		title: `${component.name} component`,
		description: component.tagline,
		alternates: { canonical },
		robots: { index: true, follow: true },
		openGraph: {
			type: "website",
			title: `${component.name} component preview`,
			description: component.tagline,
			url: canonical,
			images: [{ url: image, width: 1200, height: 630, alt: component.name }],
		},
		twitter: {
			card: "summary_large_image",
			title: `${component.name} component preview`,
			description: component.tagline,
			images: [image],
		},
	};
}

export default async function ComponentPage({
	params,
}: {
	params: Promise<{ slug: string; componentSlug: string }>;
}) {
	const { slug, componentSlug } = await params;
	const [library, component] = await Promise.all([
		fetchComponentLibrary(slug),
		fetchComponentPage(slug, componentSlug),
	]);

	if (!(library && component)) {
		notFound();
	}

	const fallbackImage = component.ogImage ?? component.screenshots?.[0];
	const homepageUrl = component.homepageUrl || library.homepageUrl;
	const repoUrl = component.repoUrl || library.repoUrl;
	const docsUrl = component.docsUrl || library.docsUrl;
	const libraryPath = `/libraries/${encodeURIComponent(library.slug)}`;
	const path = `${libraryPath}/${encodeURIComponent(componentSlug)}`;

	// Beside the page, and in the drawer on phones.
	const panel = (
		<>
			<div className="rounded-2xl bg-frame p-5">
				<h2 className="font-semibold text-sm">Get this component</h2>
				<p className="mt-1 text-muted-foreground text-xs leading-relaxed">
					Use the source package or install command from {library.name}.
				</p>
				{component.installSnippet && (
					<pre className="mt-4 whitespace-pre-wrap rounded-lg bg-background p-3 font-sans text-xs leading-relaxed [overflow-wrap:anywhere]">
						<code className="font-sans">{component.installSnippet}</code>
					</pre>
				)}
				<div className="mt-4 flex flex-wrap gap-2">
					{homepageUrl && (
						<a
							className={buttonVariants({ variant: "default", size: "sm" })}
							href={appendRef(homepageUrl)}
							rel={outboundRel()}
							target="_blank"
						>
							<ExternalLink data-icon="inline-start" />
							Visit library
						</a>
					)}
					{repoUrl && (
						<a
							className={SOFT_BUTTON}
							href={appendRef(repoUrl)}
							rel={outboundRel()}
							target="_blank"
						>
							<Code2 data-icon="inline-start" />
							Source
						</a>
					)}
					{docsUrl && (
						<a
							className={SOFT_BUTTON}
							href={appendRef(docsUrl)}
							rel={outboundRel()}
							target="_blank"
						>
							<ExternalLink data-icon="inline-start" />
							Docs
						</a>
					)}
				</div>
			</div>
			{component.categories.length > 0 && (
				<div className="rounded-2xl bg-frame p-5">
					<h2 className="font-semibold text-sm">Categories</h2>
					<div className="mt-3 flex flex-wrap gap-2">
						{component.categories.map((category) => (
							<span
								className="rounded-full bg-background px-2.5 py-1 text-muted-foreground text-xs"
								key={category}
							>
								{category}
							</span>
						))}
					</div>
				</div>
			)}
			{component.tags.length > 0 && (
				<div className="rounded-2xl bg-frame p-5">
					<h2 className="font-semibold text-sm">Tags</h2>
					<div className="mt-3 flex flex-wrap gap-2">
						{component.tags.slice(0, 12).map((tag) => (
							<span
								className="rounded-full bg-background px-2.5 py-1 text-muted-foreground text-xs"
								key={tag}
							>
								{tag}
							</span>
						))}
					</div>
				</div>
			)}
		</>
	);
	return (
		<PageShell>
			<SidePanelButton>
				<div className="space-y-4">{panel}</div>
			</SidePanelButton>
			<JsonLd
				data={[
					entryJsonLd({
						type: "SoftwareSourceCode",
						name: component.name,
						description: component.tagline,
						path,
						image: `/og/component/${encodeURIComponent(library.slug)}/${encodeURIComponent(componentSlug)}`,
						codeRepository: repoUrl,
					}),
					breadcrumbJsonLd([
						{ name: "Home", path: "/" },
						{
							name: "Components",
							path: kindListingPath("component-library"),
						},
						{ name: library.name, path: libraryPath },
						{ name: component.name, path },
					]),
				]}
			/>
			<Link
				className={cn(
					buttonVariants({ variant: "ghost", size: "sm" }),
					"mb-6 -ml-2 text-muted-foreground"
				)}
				href={`/libraries/${encodeURIComponent(library.slug)}`}
			>
				<ArrowLeft data-icon="inline-start" />
				{library.name}
			</Link>

			<div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.7fr)]">
				<section>
					<div className="mb-5 flex items-start justify-between gap-4">
						<PageHeader
							className="min-w-0"
							subtitle={component.tagline}
							title={component.name}
						/>
						<div className="flex shrink-0 items-center gap-2">
							<SavePopover
								entryId={component._id}
								name={component.name}
								size="md"
							/>
							<PageShare
								kind="component"
								path={path}
								tagline={component.tagline}
								title={component.name}
							/>
						</div>
					</div>

					<div className="overflow-hidden rounded-3xl bg-frame p-3 sm:p-6">
						<div className="flex items-center justify-center overflow-hidden rounded-xl bg-background shadow-[0_1px_2px_rgb(0_0_0/0.06),0_24px_48px_-20px_rgb(0_0_0/0.35)] sm:min-h-[460px]">
							<ComponentPreview
								detail
								fallbackImage={fallbackImage}
								name={component.name}
								preview={component.componentPreview}
							/>
						</div>
					</div>

					{component.description && (
						<div className="mt-7 max-w-3xl">
							<h2 className="mb-2 font-semibold text-base">
								About this component
							</h2>
							<p className="text-muted-foreground text-sm leading-relaxed">
								{component.description}
							</p>
						</div>
					)}
					{component.body?.keyFeatures &&
						component.body.keyFeatures.length > 0 && (
							<div className="mt-6 max-w-3xl">
								<h2 className="mb-2 font-semibold text-base">Key details</h2>
								<ul className="flex flex-col gap-2">
									{component.body.keyFeatures.map((feature) => (
										<li
											className="flex gap-2 text-muted-foreground text-sm"
											key={feature}
										>
											<span
												aria-hidden="true"
												className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/70"
											/>
											{feature}
										</li>
									))}
								</ul>
							</div>
						)}
				</section>

				<aside
					aria-label="About this component"
					className="flex flex-col gap-4 lg:pt-1"
				>
					{panel}
				</aside>
			</div>
			<ItemReplies
				className="mt-14"
				id={String(component._id)}
				itemType="entry"
				label={component.name}
			/>
		</PageShell>
	);
}
