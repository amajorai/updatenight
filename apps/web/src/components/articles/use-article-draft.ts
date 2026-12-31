"use client";

import type { ArticleContent, ArticleForEditing } from "@updatenight/types";
import { sheetIds } from "@updatenight/ui/lib/back-step";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiDelete, apiGet, apiPost, apiPut } from "@/src/lib/api";
import {
	type ArticleAction,
	type ArticleProblem,
	articleDraftApi,
	articleEditPath,
	articleProblem,
	articlePublishApi,
	canPass,
	isEmptyArticle,
	isUnauthorized,
	NEW_ARTICLE_PATH,
	newArticleId,
	newerArticle,
	sameArticle,
	saveDelay,
	tooLong,
	versionOf,
	withOrigin,
} from "@/src/lib/articles";

/** Where the words on the screen are: nowhere yet, on their way, or kept. */
export type SaveState = "changed" | "failed" | "idle" | "saved" | "saving";

export type PublishOutcome = "published" | "unchanged" | "updated";

const RETRY_MS = 30_000;

/**
 * The last save of any editor. Going away sends what is not saved yet, and an
 * editor that opens right after waits for it, so it never opens old words.
 */
let lastSave: Promise<unknown> = Promise.resolve();

export function savesDone(): Promise<unknown> {
	return lastSave;
}

function contentOf({
	allowReactions = true,
	cover,
	markdown,
	title,
}: ArticleContent) {
	return { allowReactions, cover, markdown, title };
}

const SHEET_CHECK_MS = 500;

/**
 * The first save gives a new article its address, so a reload opens it. An
 * open sheet has a history entry of its own on phones, so this waits for it.
 */
function keepAddress(id: string, here: () => boolean) {
	if (!here() || window.location.pathname !== NEW_ARTICLE_PATH) {
		return;
	}
	if (sheetIds(window.history.state).length > 0) {
		setTimeout(() => keepAddress(id, here), SHEET_CHECK_MS);
		return;
	}
	window.history.replaceState(null, "", articleEditPath(id));
}

/**
 * The words of the editor and their draft in the account. A change is saved a
 * moment after the last key, and at once when the page is left. Publishing
 * waits for a save that is under way, so an old draft never comes back after.
 * When another tab or device has a newer text, nothing is saved until the
 * writer chose which one to keep (`newer`).
 */
export function useArticleDraft(article: ArticleForEditing) {
	const { id } = article;
	const [content, setContent] = useState<ArticleContent>(() =>
		contentOf(article)
	);
	const [state, setState] = useState<SaveState>(
		article.savedAt ? "saved" : "idle"
	);
	const [hasDraft, setHasDraft] = useState(article.savedAt !== null);
	const [problem, setProblem] = useState<ArticleProblem | null>(null);
	const [busy, setBusy] = useState(false);
	const [published, setPublished] = useState(article.published);
	const [newer, setNewer] = useState<ArticleForEditing | null>(null);
	const [editor] = useState(newArticleId);

	const latest = useRef(content);
	const kept = useRef(content);
	/** The version in the account that these words started from. */
	const base = useRef(versionOf(article));
	/** The writer is asked which text to keep; nothing is saved meanwhile. */
	const asking = useRef(false);
	const sentAt = useRef<number | null>(null);
	const sending = useRef<Promise<void> | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	/** Set while publishing or deleting, and after: nothing is saved then. */
	const closed = useRef(false);
	const mounted = useRef(false);
	const saveRef = useRef<() => Promise<boolean>>(async () => false);

	const schedule = useCallback((delay: number) => {
		clearTimeout(timer.current);
		timer.current = setTimeout(() => saveRef.current(), delay);
	}, []);

	const fail = useCallback(
		(error: unknown, action: ArticleAction) => {
			setProblem(
				isUnauthorized(error)
					? {
							link: {
								href: `/login?redirect=${encodeURIComponent(articleEditPath(id))}`,
								label: "Sign in",
							},
							text: "You are signed out. Copy your last changes, then sign in again.",
						}
					: articleProblem(error, action)
			);
		},
		[id]
	);

	/** True when there is something the account does not have yet. */
	const unsaved = useCallback(
		() =>
			!(
				closed.current ||
				isEmptyArticle(latest.current) ||
				sameArticle(latest.current, kept.current)
			),
		[]
	);

	/** Takes the text of the account into the editor. */
	const take = useCallback((next: ArticleForEditing) => {
		clearTimeout(timer.current);
		asking.current = false;
		base.current = versionOf(next);
		latest.current = contentOf(next);
		kept.current = latest.current;
		setContent(latest.current);
		setHasDraft(next.savedAt !== null);
		setPublished(next.published);
		setNewer(null);
		setProblem(null);
		setState(next.savedAt ? "saved" : "idle");
	}, []);

	/** Asks which text to keep. Without own changes there is nothing to ask. */
	const meet = useCallback(
		(next: ArticleForEditing) => {
			// Not `unsaved`: that is false while publishing, also with new words.
			if (sameArticle(latest.current, kept.current)) {
				take(next);
				return;
			}
			clearTimeout(timer.current);
			asking.current = true;
			setNewer(next);
			setProblem(null);
			setState("failed");
		},
		[take]
	);

	const send = useCallback(async () => {
		const next = latest.current;
		sentAt.current = Date.now();
		setState("saving");
		try {
			const { savedAt } = await apiPut<{ savedAt: string }>(
				withOrigin(articleDraftApi(id), { base: base.current, editor }),
				next,
				{ outlivesPage: true }
			);
			base.current = savedAt;
			kept.current = next;
			setHasDraft(true);
			setProblem(null);
			keepAddress(id, () => mounted.current);
			if (unsaved()) {
				setState("changed");
				if (mounted.current) {
					schedule(saveDelay(sentAt.current, Date.now()));
				}
			} else {
				setState("saved");
			}
		} catch (error) {
			const other = newerArticle(error);
			if (other) {
				meet(other);
				if (!mounted.current) {
					toast.error(
						"Your last changes are not saved: this article has a newer version from another tab or device."
					);
				}
				return;
			}
			setState("failed");
			fail(error, "save");
			if (canPass(error) && mounted.current) {
				schedule(RETRY_MS);
			}
		}
	}, [editor, fail, id, meet, schedule, unsaved]);

	/** Saves what is not saved yet. True when nothing is left to save. */
	const save = useCallback(async (): Promise<boolean> => {
		clearTimeout(timer.current);
		while (sending.current) {
			await sending.current;
		}
		if (!unsaved()) {
			return true;
		}
		if (asking.current) {
			return false;
		}
		const long = tooLong(latest.current);
		if (long) {
			setState("failed");
			setProblem({ text: long });
			return false;
		}
		const run = send().finally(() => {
			sending.current = null;
		});
		sending.current = run;
		lastSave = run;
		await run;
		return !unsaved();
	}, [send, unsaved]);
	saveRef.current = save;

	const change = useCallback(
		(patch: Partial<ArticleContent>) => {
			latest.current = { ...latest.current, ...patch };
			setContent(latest.current);
			if (asking.current) {
				return;
			}
			if (unsaved()) {
				setState("changed");
				schedule(saveDelay(sentAt.current, Date.now()));
			} else {
				clearTimeout(timer.current);
				setState(isEmptyArticle(latest.current) ? "idle" : "saved");
			}
		},
		[schedule, unsaved]
	);

	/**
	 * Back on this tab with nothing typed: the words another tab or device
	 * saved meanwhile come in. A failure is no news; a save asks again.
	 */
	const lookForNewer = useCallback(async () => {
		const still = () =>
			mounted.current &&
			base.current !== null &&
			!(closed.current || asking.current || sending.current || unsaved());
		if (!still()) {
			return;
		}
		const started = base.current;
		try {
			const { article: now } = await apiGet<{ article: ArticleForEditing }>(
				articleDraftApi(id)
			);
			if (still() && base.current === started && versionOf(now) !== started) {
				take(now);
			}
		} catch {
			// Offline or deleted: the next save says so.
		}
	}, [id, take, unsaved]);

	useEffect(() => {
		mounted.current = true;
		const leave = () => {
			if (document.visibilityState === "hidden") {
				saveRef.current();
			} else {
				lookForNewer();
			}
		};
		const warn = (event: BeforeUnloadEvent) => {
			if (unsaved()) {
				event.preventDefault();
				saveRef.current();
			}
		};
		document.addEventListener("visibilitychange", leave);
		window.addEventListener("beforeunload", warn);
		return () => {
			mounted.current = false;
			document.removeEventListener("visibilitychange", leave);
			window.removeEventListener("beforeunload", warn);
			saveRef.current();
		};
	}, [lookForNewer, unsaved]);

	/**
	 * Closes the draft to saves, then runs `work`. The page is left after it, so
	 * the draft only opens again when it fails.
	 */
	const settle = useCallback(
		async <T>(
			action: ArticleAction,
			work: () => Promise<T>
		): Promise<T | null> => {
			clearTimeout(timer.current);
			closed.current = true;
			setBusy(true);
			setProblem(null);
			while (sending.current) {
				await sending.current;
			}
			try {
				return await work();
			} catch (error) {
				closed.current = false;
				const other = newerArticle(error);
				if (other) {
					// Also with nothing typed: they pressed Publish for these words.
					asking.current = true;
					setNewer(other);
					setState("failed");
					setBusy(false);
					return null;
				}
				// The words are kept first: what solves it may be on another page.
				if (!isUnauthorized(error)) {
					await saveRef.current();
				}
				fail(error, action);
				setBusy(false);
				return null;
			}
		},
		[fail]
	);

	/** Puts the article out. Null when it failed; the reason is `problem`. */
	const publish = useCallback(
		() =>
			settle("publish", async () => {
				const { outcome } = await apiPost<{ outcome: PublishOutcome }>(
					withOrigin(articlePublishApi(id), {
						base: base.current,
						editor,
						published,
					}),
					latest.current
				);
				return outcome;
			}),
		[editor, id, published, settle]
	);

	/** The writer's answer: the words here, or the newer ones. */
	const choose = useCallback(
		(which: "newer" | "these") => {
			if (!newer) {
				return;
			}
			if (which === "newer") {
				take(newer);
				return;
			}
			asking.current = false;
			// They saw the newer text, so the next save may go over it.
			base.current = versionOf(newer);
			kept.current = contentOf(newer);
			setNewer(null);
			setPublished(newer.published);
			setState("changed");
			saveRef.current();
		},
		[newer, take]
	);

	/** Deletes the draft. True once it is gone. */
	const discard = useCallback(
		async () =>
			(await settle("delete", async () => {
				await apiDelete(articleDraftApi(id));
				return true;
			})) ?? false,
		[id, settle]
	);

	return {
		busy,
		change,
		choose,
		content,
		discard,
		hasDraft,
		latest,
		newer,
		problem,
		publish,
		published,
		save,
		state,
	};
}
