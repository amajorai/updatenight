"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import type { CommunityPost, ShowcaseProject } from "@updatenight/types";
import {
	Select,
	SelectContent,
	SelectItem,
} from "@updatenight/ui/components/select";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronDown, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { DragEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiPost } from "@/src/lib/api";
import { COMPOSE_EVENT, COMPOSE_ID } from "@/src/lib/compose-events";
import type { PostDraft } from "./post-editor";
import { buildPostPayload } from "./post-payload";
import { POST_PHOTOS_ENABLED } from "./post-photos/photo-flag";
import { PhotoPickerButton } from "./post-photos/photo-picker-button";
import { carriesFiles, filesOf } from "./post-photos/photo-rules";
import { PhotoStrip } from "./post-photos/photo-strip";
import { usePostPhotos } from "./post-photos/use-post-photos";

/** The signed-in person the composer is shown to. */
export interface ComposerViewer {
	image?: string | null;
	name: string;
}

type PostType = CommunityPost["type"];

const POST_MAX_LENGTH = 2000;
/** The count only shows once the limit is in sight. */
const COUNT_FROM = POST_MAX_LENGTH * 0.8;
const PLACEHOLDER = "What are you working on?";
const EMPTY_DRAFT: PostDraft = { markdown: "", text: "" };
/** The choice of no project; a list choice cannot be empty. */
const NO_PROJECT = "none";

const POST_TYPES: { label: string; value: PostType }[] = [
	{ label: "Build update", value: "build-update" },
	{ label: "Just launched", value: "launch" },
	{ label: "Open discussion", value: "discussion" },
];

// Plate only runs in the browser and is not needed to draw the page, so it
// loads after it. Until then the card shows the same line the editor will.
const PostEditor = dynamic(() => import("./post-editor"), {
	loading: () => (
		<p className="min-h-7 py-0.5 text-[15px] text-foreground/35 leading-relaxed">
			{PLACEHOLDER}
		</p>
	),
	ssr: false,
});

interface PillChoice {
	label: string;
	value: string;
}

/**
 * A quiet pill that opens the site's own list of choices, the same menu as
 * everywhere else on Update Night. `onHeldChange` lets the composer keep its
 * row unfolded while the list, which sits outside the card, is open, and until
 * it has fully closed and handed the focus back to the pill.
 */
function PillSelect({
	choices,
	className,
	label,
	onHeldChange,
	onValueChange,
	value,
}: {
	choices: PillChoice[];
	className?: string;
	label: string;
	onHeldChange: (held: boolean) => void;
	onValueChange: (value: string) => void;
	value: string;
}) {
	const trigger = useRef<HTMLButtonElement>(null);
	const giveBack = useRef(false);
	return (
		<Select
			items={choices}
			onOpenChange={(open, details) => {
				if (open) {
					onHeldChange(true);
				} else {
					// A click elsewhere or a Tab away means the person moved on; a
					// pick, Escape or a second press on the pill means they stay.
					giveBack.current =
						details.reason !== "outside-press" &&
						details.reason !== "focus-out";
				}
			}}
			onOpenChangeComplete={(open) => {
				if (!open) {
					// The list is gone, so the focus would fall to the page and fold
					// the row; hand it back to the pill first.
					if (giveBack.current) {
						trigger.current?.focus({ preventScroll: true });
					}
					giveBack.current = false;
					onHeldChange(false);
				}
			}}
			onValueChange={(next) => {
				if (typeof next === "string") {
					onValueChange(next);
				}
			}}
			value={value}
		>
			<SelectPrimitive.Trigger
				aria-label={label}
				className={cn(
					"inline-flex h-8 min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-background pr-2.5 pl-3 text-[13px] text-foreground/65 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:text-foreground",
					className
				)}
				ref={trigger}
			>
				<SelectPrimitive.Value className="truncate" />
				<ChevronDown
					aria-hidden="true"
					className="size-3.5 shrink-0 text-foreground/40"
				/>
			</SelectPrimitive.Trigger>
			<SelectContent
				align="start"
				alignItemWithTrigger={false}
				// As wide as the longest choice, so a long project name is not cut.
				className="w-max min-w-44 max-w-(--available-width) rounded-2xl p-1"
			>
				{choices.map((choice) => (
					<SelectItem
						className="rounded-xl py-1.5 font-normal text-[13.5px]"
						key={choice.value}
						value={choice.value}
					>
						{choice.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

/** How long to wait for the editor, which loads after the page. */
const FOCUS_TRIES = 40;
const FOCUS_WAIT_MS = 75;

/** Brings the composer into view and puts the cursor in its text. */
function takeCursor(card: HTMLElement) {
	card.scrollIntoView({ behavior: "smooth", block: "center" });
	let tries = 0;
	const attempt = () => {
		const field = card.querySelector<HTMLElement>("[contenteditable='true']");
		if (field) {
			field.focus({ preventScroll: true });
		} else if (tries < FOCUS_TRIES) {
			tries += 1;
			window.setTimeout(attempt, FOCUS_WAIT_MS);
		}
	};
	attempt();
}

function isPostType(value: string): value is PostType {
	return POST_TYPES.some((type) => type.value === value);
}

/**
 * Where a signed-in person writes a post: one soft card with their picture and
 * the words straight on it. The tools and the Post button only show while the
 * person writes. Hashtags in the text become the tags of the post. Photos come
 * from the image button, a paste or a drop on the card, and upload at once,
 * but only while POST_PHOTOS_ENABLED is on (off until the upload route exists).
 */
export function PostComposer({
	projects,
	viewer,
}: {
	projects: ShowcaseProject[];
	viewer: ComposerViewer;
}) {
	const router = useRouter();
	const [draft, setDraft] = useState(EMPTY_DRAFT);
	const [type, setType] = useState<PostType>("build-update");
	const [projectId, setProjectId] = useState("");
	const [saving, setSaving] = useState(false);
	const [dropping, setDropping] = useState(false);
	// Which list of choices is open, if any. It sits outside the card, so the
	// row it came from must not fold while it is open. Kept per pill, so one
	// list closing late cannot fold the row under the next one.
	const [choosing, setChoosing] = useState<string | null>(null);
	const hold = (pill: string) => (held: boolean) =>
		setChoosing((current) => {
			if (held) {
				return pill;
			}
			return current === pill ? null : current;
		});
	// A new key gives a new, empty editor after a post or a cancel.
	const [editorKey, setEditorKey] = useState(0);
	const photos = usePostPhotos();
	const card = useRef<HTMLElement>(null);

	// The Post button of the rail and the welcome banner send people here:
	// from the feed with an event, from another page with the address.
	useEffect(() => {
		const compose = () => {
			if (card.current) {
				takeCursor(card.current);
			}
		};
		if (window.location.hash === `#${COMPOSE_ID}`) {
			compose();
		}
		window.addEventListener(COMPOSE_EVENT, compose);
		return () => window.removeEventListener(COMPOSE_EVENT, compose);
	}, []);

	const length = draft.markdown.length;
	const tooLong = length > POST_MAX_LENGTH;
	const hasPhotos = photos.photos.length > 0;
	const started = length > 0 || hasPhotos;
	// A post waits for its photos, and a failed one has to be removed first,
	// so nothing the person saw in the strip goes missing from the post.
	const canPost =
		length > 0 && !tooLong && !saving && !photos.busy && !photos.failed;

	function clearText() {
		setDraft(EMPTY_DRAFT);
		setProjectId("");
		setEditorKey((key) => key + 1);
	}

	function cancel() {
		clearText();
		photos.reset(true);
	}

	async function submit() {
		if (!canPost) {
			return;
		}
		setSaving(true);
		try {
			await apiPost(
				"/api/community/feed",
				buildPostPayload({ draft, photos: photos.photos, projectId, type })
			);
			clearText();
			photos.reset(false);
			toast.success("Posted");
			router.refresh();
		} catch (error) {
			if (error instanceof Error && error.message.includes("409")) {
				toast.error("Set up your public builder profile before posting.");
				router.push("/portfolio");
			} else {
				toast.error(
					error instanceof Error ? error.message : "Could not post update."
				);
			}
		} finally {
			setSaving(false);
		}
	}

	function dragOver(event: DragEvent<HTMLElement>) {
		if (!carriesFiles(event.dataTransfer)) {
			return;
		}
		event.preventDefault();
		event.dataTransfer.dropEffect = "copy";
		setDropping(true);
	}

	function dragLeave(event: DragEvent<HTMLElement>) {
		const to = event.relatedTarget;
		if (!(to instanceof Node && event.currentTarget.contains(to))) {
			setDropping(false);
		}
	}

	// Caught on the way down, before the editor would put the file in the text.
	function drop(event: DragEvent<HTMLElement>) {
		if (!carriesFiles(event.dataTransfer)) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		setDropping(false);
		photos.add(filesOf(event.dataTransfer));
	}

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: dropping files on the card is a shortcut; the Add photos button does the same from the keyboard
		<section
			aria-label="Write a post"
			className={cn(
				"flex gap-3 rounded-2xl bg-frame px-3.5 py-3 transition-shadow sm:px-4 sm:py-3.5",
				dropping && "ring-2 ring-foreground/25"
			)}
			id={COMPOSE_ID}
			onDragLeave={POST_PHOTOS_ENABLED ? dragLeave : undefined}
			onDragOver={POST_PHOTOS_ENABLED ? dragOver : undefined}
			onDropCapture={POST_PHOTOS_ENABLED ? drop : undefined}
			ref={card}
		>
			<UserAvatar
				className="size-10 shrink-0"
				image={viewer.image}
				name={viewer.name}
			/>
			<div className="min-w-0 flex-1 pt-1">
				<PostEditor
					actions={
						<>
							{length >= COUNT_FROM && (
								<span
									className={cn(
										"text-[12.5px] tabular-nums",
										tooLong ? "text-rose-600" : "text-foreground/40"
									)}
								>
									{length} / {POST_MAX_LENGTH}
								</span>
							)}
							{started && (
								// On a phone a small cross, so the kind of post and Post
								// still share one row.
								<button
									className="inline-flex size-9 items-center justify-center rounded-full text-[14px] text-foreground/55 outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:px-3.5 sm:hover:bg-transparent"
									onClick={cancel}
									title="Cancel"
									type="button"
								>
									<X aria-hidden="true" className="size-4 sm:hidden" />
									<span className="max-sm:sr-only">Cancel</span>
								</button>
							)}
							<button
								className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-foreground px-5 font-medium text-[14px] text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
								disabled={!canPost}
								onClick={submit}
								type="button"
							>
								Post
							</button>
						</>
					}
					extras={
						<>
							<PillSelect
								choices={POST_TYPES}
								label="Kind of post"
								onHeldChange={hold("type")}
								onValueChange={(value) => {
									if (isPostType(value)) {
										setType(value);
									}
								}}
								value={type}
							/>
							{projects.length > 0 && (
								<PillSelect
									choices={[
										{ label: "No project", value: NO_PROJECT },
										...projects.map((project) => ({
											label: project.title,
											value: project.id,
										})),
									]}
									className="max-w-44"
									label="Attach a project"
									onHeldChange={hold("project")}
									onValueChange={(value) =>
										setProjectId(value === NO_PROJECT ? "" : value)
									}
									value={projectId || NO_PROJECT}
								/>
							)}
						</>
					}
					held={choosing !== null}
					key={editorKey}
					label="Write a post"
					media={
						<PhotoStrip
							onAlt={photos.setAlt}
							onRemove={photos.remove}
							photos={photos.photos}
							problem={photos.problem}
						/>
					}
					onChange={setDraft}
					onPasteFiles={POST_PHOTOS_ENABLED ? photos.add : undefined}
					onSubmit={submit}
					open={started}
					placeholder={PLACEHOLDER}
					tools={
						POST_PHOTOS_ENABLED ? (
							<PhotoPickerButton onPick={photos.add} />
						) : undefined
					}
				/>
			</div>
		</section>
	);
}
