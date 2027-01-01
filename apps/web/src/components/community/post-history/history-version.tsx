import type { PostVersion, StaffPostVersion } from "@updatenight/types";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { type ReactNode, useMemo } from "react";
import { POST_TYPE_LABELS } from "../post-type-labels";
import type { TextPart } from "./text-diff";
import {
	type PhotoChange,
	type VersionChanges,
	versionChanges,
} from "./version-changes";

const ADDED =
	"rounded-[3px] bg-emerald-500/15 text-emerald-800 underline decoration-emerald-600/50 underline-offset-2 dark:text-emerald-300";
const REMOVED =
	"rounded-[3px] bg-rose-500/15 text-rose-800 line-through decoration-rose-600/50 dark:text-rose-300";

/** A piece of a version: new, gone or the same. Always plain text. */
function Part({
	children,
	kind,
}: {
	children: ReactNode;
	kind: TextPart["kind"];
}) {
	if (kind === "added") {
		return <ins className={ADDED}>{children}</ins>;
	}
	if (kind === "removed") {
		return <del className={REMOVED}>{children}</del>;
	}
	return children;
}

function Words({ parts }: { parts: TextPart[] }) {
	return parts.map(({ kind, text }, index) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: the pieces of a saved version never move
		<Part key={index} kind={kind}>
			{text}
		</Part>
	));
}

const PHOTO_NOTES = { added: "Added", removed: "Removed", same: null } as const;

function Photo({ change }: { change: PhotoChange }) {
	const { alt, kind, photo } = change;
	const note = PHOTO_NOTES[kind];
	return (
		<li className="flex w-24 flex-col gap-1">
			{photo.gone ? (
				<p className="flex size-24 items-center justify-center rounded-lg bg-background p-2 text-center text-[12px] text-foreground/60">
					Not public any more
				</p>
			) : (
				<a
					className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
					href={photo.url}
					rel="noopener noreferrer"
					target="_blank"
				>
					{/* biome-ignore lint/performance/noImgElement: post photos are served from the public bucket on its own domain */}
					<img
						alt={photo.alt || "Attached by the author"}
						className={cn(
							"size-24 rounded-lg bg-background object-cover",
							kind === "removed" && "opacity-50"
						)}
						height={96}
						loading="lazy"
						src={photo.url}
						width={96}
					/>
				</a>
			)}
			{note && (
				<span className="text-[12px]">
					<Part kind={kind}>{note}</Part>
				</span>
			)}
			{alt && (
				<span className="break-words text-[12px] text-foreground/60">
					Description: <Words parts={alt} />
				</span>
			)}
		</li>
	);
}

function VersionContent({
	changes,
	type,
}: {
	changes: VersionChanges;
	type: keyof typeof POST_TYPE_LABELS;
}) {
	const { body, photos, photosMoved, tags, typeBefore } = changes;
	return (
		<>
			{typeBefore && (
				<p className="text-[13px] text-foreground/60">
					Kind: <Part kind="removed">{POST_TYPE_LABELS[typeBefore]}</Part>{" "}
					<Part kind="added">{POST_TYPE_LABELS[type]}</Part>
				</p>
			)}
			<p className="whitespace-pre-wrap break-words text-[15px] text-foreground/85 leading-relaxed">
				<Words parts={body} />
			</p>
			{photos.length > 0 && (
				<ul className="flex flex-wrap gap-2">
					{photos.map((change) => (
						<Photo change={change} key={change.photo.id} />
					))}
				</ul>
			)}
			{photosMoved && (
				<p className="text-[13px] text-foreground/60">
					The photos are in another order.
				</p>
			)}
			{tags.length > 0 && (
				<p className="flex flex-wrap gap-x-2 gap-y-1 text-[13px] text-foreground/60">
					{tags.map(({ kind, text }) => (
						<Part key={text} kind={kind}>
							#{text}
						</Part>
					))}
				</p>
			)}
		</>
	);
}

/** Who wrote a version: moderators see the name, others only a moderator. */
function editorLine(version: PostVersion | StaffPostVersion): string | null {
	if ("editor" in version) {
		return version.byModerator
			? `by ${version.editor}, moderator`
			: `by ${version.editor}`;
	}
	return version.byModerator ? "by a moderator" : null;
}

/** One version of a post with what changed since the version before it. */
export function HistoryVersion({
	before,
	children,
	name,
	version,
}: {
	/** The version before it, if there is one. */
	before?: PostVersion;
	/** What moderators see and do under it. */
	children?: ReactNode;
	name: string;
	version: PostVersion | StaffPostVersion;
}) {
	const { content } = version;
	const old = before?.content;
	const changes = useMemo(
		() => (content ? versionChanges(content, old) : null),
		[content, old]
	);
	const editor = editorLine(version);
	return (
		<li
			className="flex min-w-0 flex-col gap-2 rounded-2xl bg-frame p-4"
			data-version={version.version}
		>
			<p className="flex flex-wrap items-baseline gap-x-1.5 text-[13px] text-foreground/60">
				<span className="font-medium text-[14px] text-foreground">{name}</span>
				<LocalTime format="dateTime" value={version.at} />
				{editor && <span>{editor}</span>}
			</p>
			{content && changes ? (
				<VersionContent changes={changes} type={content.type} />
			) : (
				<p className="text-[14px] text-foreground/60">
					Only moderators can see this version.
				</p>
			)}
			{children}
		</li>
	);
}
