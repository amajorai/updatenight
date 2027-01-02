import {
	SHARED_STACK_ID_PATTERN,
	type SharedStack,
	type SharedStackItem,
	sharedStackPath,
} from "@updatenight/types/stack";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { ComponentListCard } from "@/src/components/directory/component-list-card";
import {
	QUIET_LINK,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { JsonLd } from "@/src/components/json-ld";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { PageName } from "@/src/components/page-name";
import { PageShare } from "@/src/components/share/page-share";
import {
	AddAllToStack,
	StackOwnerActions,
} from "@/src/components/stacks/stack-page-actions";
import { isNotFoundError } from "@/src/lib/api-error";
import type { NewCatalogCartItem } from "@/src/lib/catalog-cart";
import { cartItemForEntry } from "@/src/lib/catalog-entry";
import { stackHasContent } from "@/src/lib/community-sections";
import { isCommunitySectionOpen } from "@/src/lib/community-sections-data";
import {
	type ApiEntry,
	toEntry,
	toListedComponent,
} from "@/src/lib/directory-entries";
import { stackJsonLd } from "@/src/lib/seo/community-jsonld";
import { buildMetadata } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";
import {
	groupStackItems,
	stackItemCount,
	stackShareText,
} from "@/src/lib/shared-stacks";
import { NO_INDEX } from "@/src/lib/site";
import { STACKS_PATH, YOUR_STACK_PATH } from "@/src/lib/stack-redirects";

type Stack = SharedStack<ApiEntry>;
type StackItem = SharedStackItem<ApiEntry>;
type ListedItem = StackItem & { entry: ApiEntry };

// The directory's cards, two across in the Stacks column beside the right rail.
const CARD_GRID = "grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2";
const LINK_GRID = "grid grid-cols-1 gap-2 sm:grid-cols-2";
// How many entry names the description of the page lists.
const NAMES_IN_DESCRIPTION = 4;
const WWW = /^www\./;

/** "example.com" for a link, without "www.". */
function hostOf(url: string): string {
	try {
		return new URL(url).hostname.replace(WWW, "");
	} catch {
		return "";
	}
}

/** The stack behind a link, or null when there is none. Read once per request. */
const getStack = cache(async (id: string): Promise<Stack | null> => {
	if (!SHARED_STACK_ID_PATTERN.test(id)) {
		return null;
	}
	try {
		return await serverFetch<Stack>(`/api/stacks/${id}`);
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
});

const isListed = (item: StackItem): item is ListedItem => Boolean(item.entry);

/** Every tool of a stack: its items, and for a known stack the tools the catalog has not. */
const totalCount = (stack: Stack) =>
	stack.items.length + (stack.known?.elsewhere.length ?? 0);

/** The catalog entry of an item as its card shows it, components with their slugs. */
function cardEntry(item: ListedItem) {
	return item.kind === "component"
		? toListedComponent(item.entry).entry
		: toEntry(item.entry);
}

function describeStack(stack: Stack): string {
	if (stack.description) {
		return stack.description;
	}
	const names = stack.items
		.slice(0, NAMES_IN_DESCRIPTION)
		.map((item) => item.name)
		.join(", ");
	return `${stackItemCount(totalCount(stack))} picked by ${stack.owner.name} on Update Night: ${names}.`;
}

// Indexed only while Stacks is open to search and this stack has real
// content: a known stack, or a listed one with a few tools in it.
const isIndexed = async (stack: Stack) =>
	stackHasContent(stack) && (await isCommunitySectionOpen("stacks"));

export async function generateMetadata({
	params,
}: {
	params: Promise<{ id: string }>;
}): Promise<Metadata> {
	const { id } = await params;
	const stack = await getStack(id);
	if (!stack) {
		return { robots: NO_INDEX, title: "Stack not found" };
	}
	const indexed = await isIndexed(stack);
	return {
		...buildMetadata({
			description: describeStack(stack),
			image: `/og/stack/${stack.id}`,
			imageAlt: `${stack.title} by ${stack.owner.name}`,
			noindex: !indexed,
			path: sharedStackPath(stack.id),
			title: stack.title,
		}),
		...(indexed ? {} : { robots: NO_INDEX }),
	};
}

export default async function SharedStackPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const stack = await getStack(id);
	if (!stack) {
		notFound();
	}

	const indexed = await isIndexed(stack);
	const groups = groupStackItems(stack.items);
	// What "Add all to your stack" adds: the items the catalog still lists, as
	// the same stack items their cards add one by one.
	const cartItems: NewCatalogCartItem[] = stack.items
		.filter(isListed)
		.map((item) => cartItemForEntry(cardEntry(item)));
	const path = sharedStackPath(stack.id);

	return (
		<NetworkLayout active="stacks">
			{indexed && <JsonLd data={stackJsonLd(stack)} />}
			<PageHeader
				actions={
					<>
						<AddAllToStack items={cartItems} />
						<PageShare
							kind="stack"
							path={path}
							text={stackShareText({
								itemCount: totalCount(stack),
								ownerName: stack.owner.name,
								title: stack.title,
							})}
							title={stack.title}
							triggerClassName="h-10 px-4 font-normal text-[14px]"
						/>
						{stack.mine && (
							<StackOwnerActions
								description={stack.description}
								id={stack.id}
								listed={stack.listed}
								title={stack.title}
							/>
						)}
					</>
				}
				breadcrumbs={
					<Link
						className={QUIET_LINK}
						href={stack.mine ? YOUR_STACK_PATH : STACKS_PATH}
					>
						<ArrowLeft aria-hidden="true" className="size-3.5" />
						Stacks
					</Link>
				}
				subtitle={
					<>
						<span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-foreground/70">
							by
							{stack.known ? (
								<KnownPerson person={stack.known.person} />
							) : (
								<StackOwner owner={stack.owner} />
							)}
						</span>
						{stack.description && (
							<span className="mt-3 block">{stack.description}</span>
						)}
						<span className="mt-3 block text-[13.5px] text-foreground/60 tabular-nums">
							{stackItemCount(totalCount(stack))}
							<span aria-hidden="true" className="px-1.5 text-foreground/30">
								/
							</span>
							{stack.known ? "Checked" : "Updated"}{" "}
							<LocalTime
								format="date"
								plainDays={Boolean(stack.known)}
								value={stack.updatedAt}
							/>
						</span>
					</>
				}
				title={
					stack.mine ? (
						<PageName id={stack.id} kind="stack" name={stack.title} />
					) : (
						stack.title
					)
				}
			/>

			{groups.map((group) => (
				<section className="mt-10" key={group.kind}>
					{/* One kind alone needs no title to look at, only one to hear. */}
					<h2
						className={groups.length > 1 ? `${SECTION_TITLE} mb-4` : "sr-only"}
					>
						{group.title}
						<span className="ml-2 font-normal text-foreground/60 tabular-nums">
							{group.items.length}
						</span>
					</h2>
					<StackItems items={group.items} />
				</section>
			))}

			{stack.known && stack.known.elsewhere.length > 0 && (
				<section aria-labelledby="stack-elsewhere" className="mt-12">
					<h2 className={`${SECTION_TITLE} mb-1`} id="stack-elsewhere">
						Also uses
						<span className="ml-2 font-normal text-foreground/60 tabular-nums">
							{stack.known.elsewhere.length}
						</span>
					</h2>
					<p className="mb-4 text-[13px] text-foreground/60">
						Not in the directory yet. Each opens the tool's own site.
					</p>
					<ExternalList links={stack.known.elsewhere} />
				</section>
			)}

			{stack.known && (
				<section aria-labelledby="stack-sources" className="mt-12">
					<h2 className={`${SECTION_TITLE} mb-1`} id="stack-sources">
						Sources
					</h2>
					<p className="mb-4 text-[13px] text-foreground/60">
						Where {stack.known.person.name} named these tools. Setups change, so
						check the source for the latest.
					</p>
					<ExternalList
						links={stack.known.sources.map((source) => ({
							name: source.label,
							url: source.url,
						}))}
					/>
				</section>
			)}
		</NetworkLayout>
	);
}

/** Who shared the stack: a link to their profile when it is public. */
function StackOwner({ owner }: { owner: Stack["owner"] }) {
	const who = (
		<>
			<span aria-hidden="true" className="contents">
				<UserAvatar className="size-5" name={owner.name} />
			</span>
			<span className="font-medium text-foreground">{owner.name}</span>
		</>
	);
	return owner.handle ? (
		<Link
			className="inline-flex min-w-0 items-center gap-1.5 rounded-full outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
			href={`/people/${owner.handle}`}
		>
			{who}
		</Link>
	) : (
		<span className="inline-flex min-w-0 items-center gap-1.5">{who}</span>
	);
}

/** The person behind a known stack: their own site, and what they do. */
function KnownPerson({
	person,
}: {
	person: NonNullable<Stack["known"]>["person"];
}) {
	return (
		<>
			<a
				className="inline-flex min-w-0 items-center gap-1.5 rounded-full outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
				href={person.url}
				rel="noopener noreferrer"
				target="_blank"
			>
				<span aria-hidden="true" className="contents">
					<UserAvatar className="size-5" name={person.name} />
				</span>
				<span className="font-medium text-foreground">{person.name}</span>
				<ArrowUpRight
					aria-hidden="true"
					className="size-3.5 text-foreground/45"
				/>
			</a>
			<span className="text-foreground/60">{person.role}</span>
		</>
	);
}

/** Links to other sites, as a list of rows that open in a new tab. */
function ExternalList({ links }: { links: { name: string; url: string }[] }) {
	return (
		<ul className={LINK_GRID}>
			{links.map((link) => (
				<li key={`${link.name}-${link.url}`}>
					<a
						className="flex items-center justify-between gap-3 rounded-2xl bg-frame px-4 py-3 outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring"
						href={link.url}
						rel="noopener noreferrer"
						target="_blank"
					>
						<span className="min-w-0 truncate text-[14px] text-foreground/80">
							{link.name}
						</span>
						<span className="flex shrink-0 items-center gap-1 text-[12.5px] text-foreground/60">
							{hostOf(link.url)}
							<ArrowUpRight aria-hidden="true" className="size-3.5" />
						</span>
					</a>
				</li>
			))}
		</ul>
	);
}

/**
 * The items of one kind: a directory card for each entry the catalog still
 * lists, then the ones it no longer lists by the name they were shared with.
 */
function StackItems({ items }: { items: StackItem[] }) {
	const listed = items.filter(isListed);
	const gone = items.filter((item) => !isListed(item));
	return (
		<>
			{listed.length > 0 && (
				<div className={CARD_GRID}>
					{listed.map((item) =>
						item.kind === "component" ? (
							<ComponentListCard
								key={item.entryId}
								{...toListedComponent(item.entry)}
							/>
						) : (
							<CatalogEntryCard
								entry={toEntry(item.entry)}
								key={item.entryId}
							/>
						)
					)}
				</div>
			)}
			{gone.length > 0 && (
				<ul className={`${LINK_GRID} ${listed.length > 0 ? "mt-8" : ""}`}>
					{gone.map((item) => (
						<li
							className="flex items-center justify-between gap-3 rounded-2xl bg-frame px-4 py-3"
							key={item.entryId}
						>
							<span className="min-w-0 truncate text-[14px] text-foreground/70">
								{item.name}
							</span>
							<span className="shrink-0 text-[12.5px] text-foreground/60">
								No longer listed
							</span>
						</li>
					))}
				</ul>
			)}
		</>
	);
}
