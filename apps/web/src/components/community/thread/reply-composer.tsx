"use client";

import type { CommunityPost } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { apiPost } from "@/src/lib/api";
import { ApiError } from "@/src/lib/api-error";
import { hashtagsOf } from "@/src/lib/post-markdown";
import type { PostDraft } from "../post-editor";
import { POST_PHOTOS_ENABLED } from "../post-photos/photo-flag";
import { PhotoPickerButton } from "../post-photos/photo-picker-button";
import { attachmentsOf } from "../post-photos/photo-rules";
import { PhotoStrip } from "../post-photos/photo-strip";
import { usePostPhotos } from "../post-photos/use-post-photos";
import { ReplyDock } from "./reply-dock";
import { loginHref, REPLY_EVENT, type ReplyTo } from "./thread-model";
import type { ThreadViewer } from "./thread-post";

const REPLY_MAX_LENGTH = 2000;
const COUNT_FROM = REPLY_MAX_LENGTH * 0.8;
const EMPTY_DRAFT: PostDraft = { markdown: "", text: "" };
const HTTP_UNAUTHORIZED = 401;
const HTTP_NO_PROFILE = 409;

/** Phones get the bar at the foot of the screen; wider screens the inline box. */
const PHONE_QUERY = "(max-width: 768px)";

const PostEditor = dynamic(() => import("../post-editor"), {
	loading: () => null,
	ssr: false,
});

function subscribePhone(listener: () => void) {
	const query = window.matchMedia(PHONE_QUERY);
	query.addEventListener("change", listener);
	return () => query.removeEventListener("change", listener);
}

/** True on a phone, false wider, null while the page is drawn on the server. */
function useIsPhone(): boolean | null {
	return useSyncExternalStore(
		subscribePhone,
		() => window.matchMedia(PHONE_QUERY).matches,
		() => null
	);
}

/** Puts the cursor in the editor once it has loaded. */
function focusEditor(box: HTMLElement | null, scroll: boolean) {
	if (!box) {
		return;
	}
	if (scroll) {
		box.scrollIntoView({ behavior: "smooth", block: "center" });
	}
	let tries = 0;
	const attempt = () => {
		const field = box.querySelector<HTMLElement>("[contenteditable='true']");
		if (field) {
			field.focus({ preventScroll: true });
		} else if (tries < 40) {
			tries += 1;
			window.setTimeout(attempt, 75);
		}
	};
	attempt();
}

interface ReplyFormProps {
	/** Whom the reply answers, as the placeholder says it: "@ada", a title. */
	label: string;
	onSent: (post: CommunityPost) => void;
	/** The page to come back to after signing in. */
	returnTo: string;
	to: ReplyTo;
	viewer: ThreadViewer | null;
}

/** The words, photos and sending of one reply box. */
function useReplyForm({ onSent, to }: Pick<ReplyFormProps, "onSent" | "to">) {
	const router = useRouter();
	const [draft, setDraft] = useState(EMPTY_DRAFT);
	const [saving, setSaving] = useState(false);
	const [editorKey, setEditorKey] = useState(0);
	const photos = usePostPhotos();
	const length = draft.markdown.length;
	const tooLong = length > REPLY_MAX_LENGTH;
	const started = length > 0 || photos.photos.length > 0;
	const canSend =
		draft.markdown.trim().length > 0 &&
		!tooLong &&
		!saving &&
		!photos.busy &&
		!photos.failed;

	function clear(keepPhotos: boolean) {
		setDraft(EMPTY_DRAFT);
		setEditorKey((key) => key + 1);
		photos.reset(keepPhotos);
	}

	async function send(): Promise<boolean> {
		if (!canSend) {
			return false;
		}
		setSaving(true);
		const attachments = attachmentsOf(photos.photos);
		try {
			const result = await apiPost<{ id: string; post: CommunityPost }>(
				"/api/community/feed",
				{
					body: draft.markdown,
					tags: hashtagsOf(draft.text),
					...to,
					...(attachments.length > 0 && { attachments }),
				}
			);
			clear(false);
			onSent(result.post);
			toast.success("Reply posted");
			return true;
		} catch (error) {
			if (error instanceof ApiError && error.status === HTTP_NO_PROFILE) {
				toast.error("Set up your public builder profile before replying.");
				router.push("/portfolio");
			} else if (
				error instanceof ApiError &&
				error.status === HTTP_UNAUTHORIZED
			) {
				router.push(loginHref(window.location.pathname));
			} else {
				toast.error(
					error instanceof Error ? error.message : "Could not post the reply."
				);
			}
			return false;
		} finally {
			setSaving(false);
		}
	}

	return {
		canSend,
		clear,
		draft,
		editorKey,
		length,
		photos,
		saving,
		send,
		setDraft,
		started,
		tooLong,
	};
}

type ReplyForm = ReturnType<typeof useReplyForm>;

/** The editor with its row: the count near the limit, Cancel and Reply. */
function ReplyEditor({
	form,
	label,
	onCancel,
	open,
	onSend,
}: {
	form: ReplyForm;
	label: string;
	/** Shown while there is something to cancel, or always when given `open`. */
	onCancel: () => void;
	onSend: () => void;
	open: boolean;
}) {
	return (
		<PostEditor
			actions={
				<>
					{form.length >= COUNT_FROM && (
						<span
							className={cn(
								"text-[12.5px] tabular-nums",
								form.tooLong ? "text-rose-600" : "text-foreground/40"
							)}
						>
							{form.length} / {REPLY_MAX_LENGTH}
						</span>
					)}
					{(form.started || open) && (
						<button
							className="inline-flex size-9 items-center justify-center rounded-full text-[14px] text-foreground/55 outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:px-3.5 sm:hover:bg-transparent"
							onClick={onCancel}
							title="Cancel"
							type="button"
						>
							<X aria-hidden="true" className="size-4 sm:hidden" />
							<span className="max-sm:sr-only">Cancel</span>
						</button>
					)}
					<button
						className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-foreground px-5 font-medium text-[14px] text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
						disabled={!form.canSend}
						onClick={onSend}
						type="button"
					>
						Reply
					</button>
				</>
			}
			key={form.editorKey}
			label={`Reply to ${label}`}
			media={
				<PhotoStrip
					onAlt={form.photos.setAlt}
					onRemove={form.photos.remove}
					photos={form.photos.photos}
					problem={form.photos.problem}
				/>
			}
			onChange={form.setDraft}
			onPasteFiles={POST_PHOTOS_ENABLED ? form.photos.add : undefined}
			onSubmit={onSend}
			open={form.started || open}
			placeholder={`Reply to ${label}`}
			tools={
				POST_PHOTOS_ENABLED ? (
					<PhotoPickerButton onPick={form.photos.add} />
				) : undefined
			}
		/>
	);
}

/** The sign-in button a visitor gets in place of the reply box. */
function SignInToReply({ returnTo }: { returnTo: string }) {
	return (
		<Link
			className="inline-flex h-9 pointer-coarse:h-11 shrink-0 items-center justify-center rounded-full bg-foreground px-5 font-medium text-[14px] text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring"
			href={loginHref(returnTo)}
		>
			Sign in
		</Link>
	);
}

/** A tap on the reply button of the post brings the reply box up. */
function useReplyRequest(onRequest: () => void) {
	const latest = useRef(onRequest);
	latest.current = onRequest;
	useEffect(() => {
		const listen = () => latest.current();
		window.addEventListener(REPLY_EVENT, listen);
		return () => window.removeEventListener(REPLY_EVENT, listen);
	}, []);
}

/**
 * The reply box at the top of the replies on a wide screen: the same soft
 * card and editor as the feed's composer, with Reply in place of Post. A
 * visitor gets a line that leads to signing in.
 */
export function InlineReplyComposer(props: ReplyFormProps) {
	const { label, returnTo, viewer } = props;
	const form = useReplyForm(props);
	const isPhone = useIsPhone();
	const box = useRef<HTMLElement>(null);
	useReplyRequest(() => {
		if (isPhone === false) {
			focusEditor(box.current, true);
		}
	});

	return (
		<section
			aria-label="Write a reply"
			className="flex items-center gap-3 rounded-2xl bg-frame px-3.5 py-3 max-[768px]:hidden sm:px-4 sm:py-3.5"
			id="reply"
			ref={box}
		>
			{viewer ? (
				<>
					<UserAvatar
						className="size-10 shrink-0 self-start"
						image={viewer.image}
						name={viewer.name}
					/>
					<div className="min-w-0 flex-1 self-start pt-1">
						{isPhone === false ? (
							<ReplyEditor
								form={form}
								label={label}
								onCancel={() => form.clear(true)}
								onSend={form.send}
								open={false}
							/>
						) : (
							<p className="min-h-7 py-0.5 text-[15px] text-foreground/35 leading-relaxed">
								Reply to {label}
							</p>
						)}
					</div>
				</>
			) : (
				<>
					<p className="min-w-0 flex-1 pl-1 text-[15px] text-foreground/60">
						Sign in to reply to {label}
					</p>
					<SignInToReply returnTo={returnTo} />
				</>
			)}
		</section>
	);
}

const BAR_SURFACE =
	"bg-popover text-popover-foreground shadow-[0_12px_32px_-12px_rgb(0_0_0/0.28)] ring-1 ring-foreground/8 dark:shadow-[0_12px_32px_-12px_rgb(0_0_0/0.7)]";

/**
 * The phone's reply bar, as on Threads: "Reply to @name" stuck to the foot
 * of the screen, above the tab bar. A tap opens the full editor in its
 * place; Cancel or a sent reply folds it again. A visitor's tap goes to
 * signing in. Put it last in the thread's column, so it can stick.
 */
export function PhoneReplyBar(props: ReplyFormProps) {
	const { label, returnTo, viewer } = props;
	const form = useReplyForm(props);
	const isPhone = useIsPhone();
	const [open, setOpen] = useState(false);
	const box = useRef<HTMLDivElement>(null);
	useReplyRequest(() => {
		if (isPhone && viewer) {
			setOpen(true);
		}
	});

	useEffect(() => {
		if (open) {
			focusEditor(box.current, false);
		}
	}, [open]);

	async function send() {
		if (await form.send()) {
			setOpen(false);
		}
	}

	const pill = cn(
		BAR_SURFACE,
		"flex h-12 w-full items-center gap-2.5 rounded-full pr-4 pl-2 text-left text-[15px] text-foreground/55 outline-none focus-visible:ring-2 focus-visible:ring-ring"
	);

	return (
		<ReplyDock className="min-[769px]:hidden" id="thread-reply">
			{viewer && open && (
				<div
					className={cn(
						BAR_SURFACE,
						"flex max-h-[min(50dvh,420px)] gap-3 overflow-y-auto overscroll-contain rounded-3xl px-3.5 py-3"
					)}
					ref={box}
				>
					<UserAvatar
						className="size-9 shrink-0"
						image={viewer.image}
						name={viewer.name}
					/>
					<div className="min-w-0 flex-1 pt-0.5">
						<ReplyEditor
							form={form}
							label={label}
							onCancel={() => {
								form.clear(true);
								setOpen(false);
							}}
							onSend={send}
							open
						/>
					</div>
				</div>
			)}
			{viewer && !open && (
				<button className={pill} onClick={() => setOpen(true)} type="button">
					<UserAvatar
						className="size-8 shrink-0"
						image={viewer.image}
						name={viewer.name}
					/>
					<span className="min-w-0 truncate">Reply to {label}</span>
				</button>
			)}
			{!viewer && (
				<Link className={pill} href={loginHref(returnTo)}>
					<span
						aria-hidden="true"
						className="size-8 shrink-0 rounded-full bg-frame"
					/>
					<span className="min-w-0 truncate">Reply to {label}</span>
					<span className="ml-auto shrink-0 font-medium text-[14px] text-foreground">
						Sign in
					</span>
				</Link>
			)}
		</ReplyDock>
	);
}
