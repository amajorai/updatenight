"use client";

import type {
	QuickSearchPerson,
	QuickSearchPost,
	QuickSearchProject,
	QuickSearchReply,
	QuickSearchResult,
} from "@updatenight/types";
import { EntryLogoImage } from "@updatenight/ui/components/entry-logo-image";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { CornerDownLeft, Star } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { TimeAgo } from "@/src/components/time-ago";
import {
	highlightParts,
	SEARCH_GROUP_ROWS,
	SEARCH_GROUPS,
	type SearchRow,
} from "./composer-model";

const ROW =
	"flex min-h-10 pointer-coarse:min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-[14px] outline-none transition-colors hover:bg-muted data-[active=true]:bg-muted";

function Highlighted({ q, text }: { q: string; text: string }) {
	return (
		<>
			{highlightParts(text, q).map((part, index) =>
				part.match ? (
					<span
						className="font-medium text-foreground"
						// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed line
						key={index}
					>
						{part.text}
					</span>
				) : (
					part.text
				)
			)}
		</>
	);
}

const TRAILING_ZERO = /\.0$/;

function compactStars(stars: number): string {
	if (stars >= 1000) {
		const thousands = stars / 1000;
		const shown =
			thousands >= 10
				? String(Math.round(thousands))
				: thousands.toFixed(1).replace(TRAILING_ZERO, "");
		return `${shown}k`;
	}
	return String(stars);
}

function PostRow({
	post,
	q,
}: {
	post: QuickSearchPost | QuickSearchReply;
	q: string;
}) {
	const on = "onTitle" in post ? post.onTitle : null;
	return (
		<>
			<UserAvatar
				className="size-7 shrink-0 self-start"
				image={post.author.image}
				name={post.author.name}
			/>
			<span className="min-w-0 flex-1">
				<span className="flex min-w-0 items-center gap-1 text-[13px] text-foreground/60">
					<span className="truncate font-medium text-foreground/80">
						{post.author.name}
					</span>
					<span aria-hidden="true">·</span>
					<TimeAgo className="shrink-0" value={post.createdAt} />
					{on && (
						// The title gives way before the name does.
						<span className="min-w-0 shrink-[9999] truncate">on "{on}"</span>
					)}
				</span>
				<span className="block truncate text-foreground/70">
					<Highlighted q={q} text={post.excerpt} />
				</span>
			</span>
		</>
	);
}

function PersonRow({ person, q }: { person: QuickSearchPerson; q: string }) {
	return (
		<>
			<UserAvatar
				className="size-7 shrink-0"
				image={person.image}
				name={person.name}
			/>
			<span className="min-w-0 truncate text-foreground/80">
				<Highlighted q={q} text={person.name} />
			</span>
			<span className="min-w-0 shrink-[9999] truncate text-[13px] text-foreground/60">
				@{person.handle}
			</span>
		</>
	);
}

function ProjectRow({
	project,
	q,
}: {
	project: QuickSearchProject;
	q: string;
}) {
	const letter = (
		<span
			aria-hidden="true"
			className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted font-medium text-[13px] text-foreground/60"
		>
			{project.name.slice(0, 1).toUpperCase()}
		</span>
	);
	return (
		<>
			{project.logo ? (
				<EntryLogoImage
					className="size-7 shrink-0 rounded-lg object-cover"
					fallback={letter}
					src={project.logo}
				/>
			) : (
				letter
			)}
			<span className="min-w-0 truncate text-foreground/80">
				<Highlighted q={q} text={project.name} />
			</span>
			{typeof project.stars === "number" && project.stars > 0 && (
				<span className="ml-auto inline-flex shrink-0 items-center gap-1 text-[13px] text-foreground/60 tabular-nums">
					<Star aria-hidden="true" className="size-3.5" />
					{compactStars(project.stars)}
				</span>
			)}
		</>
	);
}

/** What a row shows, found by its place in the flat list of rows. */
function rowContent(
	row: SearchRow,
	result: QuickSearchResult
): ReactNode | null {
	const id = row.id.slice(row.id.indexOf("-") + 1);
	switch (row.group) {
		case "posts": {
			const post = result.posts.find((item) => item.id === id);
			return post ? <PostRow post={post} q={result.q} /> : null;
		}
		case "replies": {
			const reply = result.replies.find((item) => item.id === id);
			return reply ? <PostRow post={reply} q={result.q} /> : null;
		}
		case "people": {
			const person = result.people.find((item) => item.handle === id);
			return person ? <PersonRow person={person} q={result.q} /> : null;
		}
		case "projects": {
			const project = result.projects.find((item) => item.id === id);
			return project ? <ProjectRow project={project} q={result.q} /> : null;
		}
		default:
			return (
				<>
					<span className="min-w-0 flex-1 truncate text-foreground/70">
						See all results for "{result.q}"
					</span>
					<CornerDownLeft
						aria-hidden="true"
						className="size-4 shrink-0 text-foreground/40 max-md:hidden"
					/>
				</>
			);
	}
}

export function searchOptionId(listId: string, row: SearchRow): string {
	return `${listId}-${row.id}`;
}

/**
 * The live results above the bar in Search mode, or under it in the dialog:
 * Posts, Replies, People and Projects, three rows each, and a row to the full
 * search page. The box keeps the focus; the arrow keys move the active row
 * (`activeIndex`).
 */
export function SearchPanel({
	activeIndex,
	error,
	inline = false,
	listId,
	loading,
	onOpen,
	result,
	rows,
}: {
	activeIndex: number;
	error: string | null;
	/** In the dialog: straight on its surface, with all the room that is left. */
	inline?: boolean;
	listId: string;
	loading: boolean;
	/** A row was opened with a click. */
	onOpen: () => void;
	result: QuickSearchResult | null;
	rows: SearchRow[];
}) {
	const empty = result !== null && rows.length === 1;
	return (
		<div
			className={cn(
				"overflow-y-auto overscroll-contain",
				inline
					? "-mx-1.5 min-h-0 flex-1"
					: [
							"mb-2 rounded-3xl bg-popover p-1.5 text-popover-foreground shadow-[0_12px_32px_-12px_rgb(0_0_0/0.28)] dark:shadow-[0_12px_32px_-12px_rgb(0_0_0/0.7)]",
							"max-h-[calc(50dvh-7.5rem)] md:max-h-[420px]",
							"motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-reduce:fade-in motion-safe:animate-in motion-safe:duration-200 motion-reduce:animate-in motion-reduce:duration-200",
						],
				loading && "opacity-60 transition-opacity"
			)}
		>
			{error && (
				<p className="px-2.5 py-2 text-[14px] text-foreground/60" role="alert">
					{error}
				</p>
			)}
			{!error && empty && result && (
				<p className="px-2.5 py-2 text-[14px] text-foreground/60">
					No matches for "{result.q}"
				</p>
			)}
			{!error && result && !empty && (
				<div aria-label="Search results" id={listId} role="listbox">
					{SEARCH_GROUPS.map((group) => {
						const groupRows = rows
							.filter((row) => row.group === group.key)
							.slice(0, SEARCH_GROUP_ROWS);
						if (groupRows.length === 0) {
							return null;
						}
						return (
							// biome-ignore lint/a11y/useSemanticElements: a group of options inside a listbox
							<div
								aria-labelledby={`${listId}-${group.key}`}
								className="pb-1"
								key={group.key}
								role="group"
							>
								<p
									className="px-2.5 pt-1.5 pb-1 font-medium text-[12.5px] text-foreground/60"
									id={`${listId}-${group.key}`}
								>
									{group.label}
								</p>
								{groupRows.map((row) => (
									<OptionLink
										active={rows.indexOf(row) === activeIndex}
										id={searchOptionId(listId, row)}
										key={row.id}
										onOpen={onOpen}
										row={row}
									>
										{rowContent(row, result)}
									</OptionLink>
								))}
							</div>
						);
					})}
					{rows
						.filter((row) => row.group === "all")
						.map((row) => (
							<OptionLink
								active={rows.indexOf(row) === activeIndex}
								id={searchOptionId(listId, row)}
								key={row.id}
								onOpen={onOpen}
								row={row}
							>
								{rowContent(row, result)}
							</OptionLink>
						))}
				</div>
			)}
		</div>
	);
}

function OptionLink({
	active,
	children,
	id,
	onOpen,
	row,
}: {
	active: boolean;
	children: ReactNode;
	id: string;
	onOpen: () => void;
	row: SearchRow;
}) {
	return (
		<Link
			aria-selected={active}
			className={ROW}
			data-active={active}
			href={row.href}
			id={id}
			onClick={onOpen}
			// The box keeps the focus, so the arrow keys keep working.
			onMouseDown={(event) => event.preventDefault()}
			role="option"
			tabIndex={-1}
		>
			{children}
		</Link>
	);
}
