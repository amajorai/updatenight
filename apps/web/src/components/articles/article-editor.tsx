"use client";

import {
	ARTICLE_MAX_LENGTH,
	ARTICLE_TITLE_MAX_LENGTH,
	type ArticleForEditing,
} from "@updatenight/types";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { cn } from "@updatenight/ui/lib/utils";
import { ImagePlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { ReactionSwitch } from "@/src/components/community/reactions/reaction-switch";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import {
	insertImage,
	insertLink,
	type Selected,
} from "@/src/lib/article-edits";
import {
	ARTICLE_DRAFTS_PATH,
	type ArticleProblem,
	articleEditPath,
	articlePath,
	notReadyToPublish,
	tooLong,
} from "@/src/lib/articles";
import { leavePost } from "@/src/lib/leave-post";
import { isSearchShortcut } from "@/src/lib/search-shortcut";
import { isShortcut } from "@/src/lib/shortcuts/list";
import { useShortcuts } from "@/src/lib/shortcuts/use-shortcuts";
import { ArticleBody } from "./article-body";
import { ArticleEditorBar } from "./article-editor-bar";
import { ArticleCover } from "./article-image";
import { ArticleLinkDialog, type LinkKind } from "./article-link-dialog";
import { ArticleToolbar, makeBold, makeItalic } from "./article-toolbar";
import { type PublishOutcome, useArticleDraft } from "./use-article-draft";
import { useTextEdits } from "./use-text-edits";

const TITLE_TEXT =
	"font-semibold text-[28px] text-foreground leading-tight tracking-[-0.015em] sm:text-[36px]";
const LINE_BREAKS = /\s*\n\s*/g;
/** The count shows from here on, so it does not nag a short text. */
const COUNT_FROM = ARTICLE_MAX_LENGTH * 0.9;

const PUBLISHED: Record<PublishOutcome, string> = {
	published: "Article published",
	unchanged: "Nothing was changed",
	updated: "Article updated",
};

function Problem({ problem }: { problem: ArticleProblem }) {
	return (
		<p
			className="mb-5 rounded-2xl bg-destructive/10 px-4 py-3 text-[14px] text-destructive"
			role="alert"
		>
			{problem.text}{" "}
			{problem.link && (
				// The words may not be saved, so this page stays open.
				<Link
					className="font-medium underline underline-offset-2"
					href={problem.link.href}
					rel="noopener"
					target="_blank"
				>
					{problem.link.label}
				</Link>
			)}
		</p>
	);
}

/**
 * Another tab or device saved this article since it was opened here. Nothing
 * is thrown away until the writer says which text stays.
 */
function NewerText({
	id,
	onChoose,
}: {
	id: string;
	onChoose: (which: "newer" | "these") => void;
}) {
	return (
		<div
			className="mb-5 rounded-2xl bg-frame px-4 py-4 text-[14px]"
			role="alert"
		>
			<p className="font-medium text-foreground">
				There is a newer version of this article
			</p>
			<p className="mt-1 text-foreground/70">
				It was saved in another tab or on another device. Nothing is saved here
				until you choose which one to keep. The other one is gone after that.{" "}
				<Link
					className="font-medium text-foreground underline underline-offset-2"
					href={articleEditPath(id)}
					rel="noopener"
					target="_blank"
				>
					See the newer version
				</Link>
			</p>
			<div className="mt-3 flex flex-wrap gap-2">
				<button
					className={pillClass(false, "bg-background")}
					onClick={() => onChoose("newer")}
					type="button"
				>
					Use the newer version
				</button>
				<button
					className={pillClass(false, "bg-background")}
					onClick={() => onChoose("these")}
					type="button"
				>
					Keep the words here
				</button>
			</div>
		</div>
	);
}

/** The cover while it is edited, or the button that adds one. */
function CoverField({
	cover,
	onPick,
	onRemove,
}: {
	cover: string | null;
	onPick: () => void;
	onRemove: () => void;
}) {
	if (!cover) {
		return (
			<button
				className={cn(pillClass(false), "mb-5")}
				onClick={onPick}
				type="button"
			>
				<ImagePlus aria-hidden="true" className="size-4" />
				Add a cover
			</button>
		);
	}
	return (
		<div className="mb-6">
			<ArticleCover
				className="rounded-2xl"
				fallback={
					<p className="rounded-2xl bg-frame px-4 py-3 text-[14px] text-foreground/60">
						This cover did not load, so readers do not see it. Check its link.
					</p>
				}
				sizes="(min-width: 768px) 680px, 100vw"
				src={cover}
			/>
			<div className="mt-2 flex gap-2">
				<button className={pillClass(false)} onClick={onPick} type="button">
					Change cover
				</button>
				<button className={pillClass(false)} onClick={onRemove} type="button">
					Remove cover
				</button>
			</div>
		</div>
	);
}

function Preview({
	cover,
	markdown,
	title,
}: Pick<ArticleForEditing, "cover" | "markdown" | "title">) {
	return (
		<div data-article-preview="">
			{cover && (
				<ArticleCover
					className="mb-6 rounded-2xl"
					sizes="(min-width: 768px) 680px, 100vw"
					src={cover}
				/>
			)}
			<p className={cn(TITLE_TEXT, "text-balance break-words")}>
				{title.trim() || "No title yet"}
			</p>
			<div className="mt-7">
				{markdown.trim() ? (
					<ArticleBody markdown={markdown} />
				) : (
					<p className="text-[15px] text-foreground/60">
						Nothing is written yet.
					</p>
				)}
			</div>
		</div>
	);
}

interface LinkAsk {
	kind: LinkKind;
	round: number;
	/** The text and its selection when the dialog opened. */
	selected: Selected;
}

/** Writes one article: its cover, title and text, saved as a draft. */
export function ArticleEditor({ article }: { article: ArticleForEditing }) {
	const { id } = article;
	const router = useRouter();
	const draft = useArticleDraft(article);
	const { change, content, latest, published } = draft;
	const { confirm, dialog } = useConfirm();
	const [preview, setPreview] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [asking, setAsking] = useState(false);
	const [ask, setAsk] = useState<LinkAsk>({
		kind: "link",
		round: 0,
		selected: { end: 0, start: 0, text: "" },
	});
	const box = useRef<HTMLTextAreaElement>(null);
	const setText = useCallback(
		(markdown: string) => {
			setNotice(null);
			change({ markdown });
		},
		[change]
	);
	const { apply, edit, restore, selected } = useTextEdits(box, setText);

	function open(kind: LinkKind) {
		setAsk({ kind, round: ask.round + 1, selected: selected() });
		setAsking(true);
	}

	function insert(address: string, words: string) {
		setAsking(false);
		if (ask.kind === "cover") {
			change({ cover: address });
			return;
		}
		const now = { ...ask.selected, text: latest.current.markdown };
		apply(
			ask.kind === "link"
				? insertLink(now, { href: address, label: words })
				: insertImage(now, { alt: words, src: address }),
			now.text
		);
	}

	async function publish() {
		const reason = notReadyToPublish(latest.current);
		setNotice(reason);
		if (reason) {
			setPreview(false);
			return;
		}
		const outcome = await draft.publish();
		if (outcome) {
			toast.success(PUBLISHED[outcome]);
			router.replace(articlePath(id));
		}
	}

	async function discard() {
		const sure = await confirm({
			actionLabel: published ? "Discard changes" : "Delete draft",
			description: published
				? "The published article stays as it is."
				: "The words are gone for good.",
			destructive: true,
			title: published ? "Discard your changes?" : "Delete this draft?",
		});
		if (sure && (await draft.discard())) {
			toast.success(published ? "Changes discarded" : "Draft deleted");
			await leavePost(router, {
				above: published ? articlePath(id) : ARTICLE_DRAFTS_PATH,
				path: window.location.pathname,
			});
		}
	}

	// The two fields act on these themselves, so here they are only listed.
	useShortcuts({
		"article.bold": {},
		"article.italic": {},
		"article.link": {},
		"article.save": {},
	});

	function shortcuts(event: KeyboardEvent<HTMLTextAreaElement>) {
		const press = event.nativeEvent;
		const inText = event.currentTarget === box.current;
		let run: (() => unknown) | undefined;
		if (isShortcut(press, "article.save")) {
			run = draft.save;
		} else if (inText && isShortcut(press, "article.bold")) {
			run = () => edit(makeBold);
		} else if (inText && isShortcut(press, "article.italic")) {
			run = () => edit(makeItalic);
		} else if (inText && isSearchShortcut(press)) {
			// The keys of the search, which does not open over the link then.
			run = () => open("link");
		}
		if (run) {
			event.preventDefault();
			run();
		}
	}

	const length = content.markdown.length;
	const long = tooLong(content);
	const problem = notice ? { text: notice } : draft.problem;

	return (
		<>
			<ArticleEditorBar
				busy={draft.busy || draft.newer !== null}
				hasDraft={draft.hasDraft}
				id={id}
				onDiscard={discard}
				onPreview={setPreview}
				onPublish={publish}
				onSave={draft.save}
				preview={preview}
				published={published}
				state={draft.state}
			/>
			{draft.newer && <NewerText id={id} onChoose={draft.choose} />}
			{problem && <Problem problem={problem} />}
			{preview && <Preview {...content} />}
			{/* Stays on the page under the preview, so undo keeps working. */}
			<div className={cn(preview && "hidden")}>
				<CoverField
					cover={content.cover}
					onPick={() => open("cover")}
					onRemove={() => change({ cover: null })}
				/>
				<textarea
					aria-label="Title"
					className={cn(
						TITLE_TEXT,
						"field-sizing-content block w-full resize-none bg-transparent outline-none placeholder:text-foreground/60"
					)}
					enterKeyHint="next"
					maxLength={ARTICLE_TITLE_MAX_LENGTH}
					onChange={(event) => {
						setNotice(null);
						change({ title: event.target.value.replace(LINE_BREAKS, " ") });
					}}
					onKeyDown={(event) => {
						if (event.key === "Enter" && !event.nativeEvent.isComposing) {
							event.preventDefault();
							box.current?.focus();
							return;
						}
						shortcuts(event);
					}}
					placeholder="Title"
					readOnly={draft.busy}
					rows={1}
					value={content.title}
				/>
				<div className="sticky top-[env(safe-area-inset-top)] z-20 -mx-1 mt-4 bg-background px-1 py-2">
					<ArticleToolbar
						edit={edit}
						onBack={() => box.current?.focus()}
						onLink={() => open("link")}
						onPicture={() => open("picture")}
					/>
				</div>
				<textarea
					aria-describedby="article-length"
					aria-label="Text of the article"
					className="field-sizing-content mt-2 block min-h-[55vh] w-full resize-none break-words bg-transparent text-[17px] text-foreground/85 leading-[1.7] outline-none placeholder:text-foreground/60"
					onChange={(event) => setText(event.target.value)}
					onFocus={() => requestAnimationFrame(restore)}
					onKeyDown={shortcuts}
					placeholder="Write your article"
					readOnly={draft.busy}
					ref={box}
					value={content.markdown}
				/>
				<p
					className={cn(
						"mt-2 text-[13px]",
						long ? "text-destructive" : "text-foreground/60"
					)}
					id="article-length"
				>
					{long ??
						(length > COUNT_FROM
							? `${(ARTICLE_MAX_LENGTH - length).toLocaleString("en-US")} characters left.`
							: "")}
				</p>
				<ReactionSwitch
					className="mt-4"
					disabled={draft.busy}
					on={content.allowReactions ?? true}
					onChange={(allowReactions) => change({ allowReactions })}
				/>
			</div>
			<ArticleLinkDialog
				finalFocus={ask.kind === "cover" ? undefined : box}
				initialWords={
					ask.kind === "cover"
						? ""
						: ask.selected.text.slice(ask.selected.start, ask.selected.end)
				}
				kind={ask.kind}
				onDone={insert}
				onOpenChange={setAsking}
				open={asking}
				round={ask.round}
			/>
			{dialog}
		</>
	);
}
