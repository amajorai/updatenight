"use client";

import type { ArticleForEditing } from "@updatenight/types";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { cn } from "@updatenight/ui/lib/utils";
import { FileText } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackButton } from "@/src/components/back-button";
import { EmptyState } from "@/src/components/community/empty-state";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { apiGet } from "@/src/lib/api";
import { isNotFoundError } from "@/src/lib/api-error";
import {
	ARTICLE_DRAFTS_PATH,
	type ArticleProblem,
	articleDraftApi,
	articleEditPath,
	articleOfEditPath,
	articleProblem,
	isUnauthorized,
	newArticleId,
} from "@/src/lib/articles";
import { ArticleEditor } from "./article-editor";
import { savesDone } from "./use-article-draft";

/** A screen tall, so the footer is never in view and then pushed down. */
export function EditorSkeleton() {
	return (
		<div className="min-h-svh">
			<span className="sr-only" role="status">
				Loading
			</span>
			<Skeleton className="mb-7 h-9 w-full rounded-full" />
			<Skeleton className="h-10 w-3/4" />
			<Skeleton className="mt-6 h-10 w-80 max-w-full rounded-full" />
			<div className="mt-6 flex flex-col gap-3">
				<Skeleton className="h-4 w-full" />
				<Skeleton className="h-4 w-11/12" />
				<Skeleton className="h-4 w-2/3" />
			</div>
		</div>
	);
}

type Loaded =
	| { article: ArticleForEditing; kind: "ready" }
	| { kind: "failed"; problem: ArticleProblem }
	| { kind: "loading" }
	| { kind: "missing" };

/**
 * Opens a saved article. It is always read in the browser when the page
 * shows, so Back and Forward never bring old words into the editor.
 */
function SavedArticle({ id }: { id: string }) {
	const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
	const [attempt, setAttempt] = useState(0);

	const load = useCallback(async (): Promise<Loaded> => {
		await savesDone();
		try {
			const { article } = await apiGet<{ article: ArticleForEditing }>(
				articleDraftApi(id)
			);
			return { article, kind: "ready" };
		} catch (error) {
			if (isNotFoundError(error)) {
				return { kind: "missing" };
			}
			if (isUnauthorized(error)) {
				const back = encodeURIComponent(articleEditPath(id));
				return {
					kind: "failed",
					problem: {
						link: { href: `/login?redirect=${back}`, label: "Sign in" },
						text: "Sign in to open this article.",
					},
				};
			}
			return { kind: "failed", problem: articleProblem(error, "load") };
		}
	}, [id]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: another attempt loads again
	useEffect(() => {
		let here = true;
		setLoaded({ kind: "loading" });
		load().then((next) => {
			if (here) {
				setLoaded(next);
			}
		});
		return () => {
			here = false;
		};
	}, [attempt, load]);

	if (loaded.kind === "loading") {
		return <EditorSkeleton />;
	}
	if (loaded.kind === "ready") {
		return <ArticleEditor article={loaded.article} />;
	}
	return (
		<>
			<div className="mb-5">
				<BackButton fallback={ARTICLE_DRAFTS_PATH} />
			</div>
			{loaded.kind === "missing" ? (
				<EmptyState
					actionHref={ARTICLE_DRAFTS_PATH}
					actionLabel="See your drafts"
					description="It was deleted, or another account wrote it."
					icon={FileText}
					title="This article is not here"
				/>
			) : (
				<div className="rounded-2xl bg-frame px-5 py-10 text-center">
					<p className="text-[14.5px] text-foreground/70" role="alert">
						{loaded.problem.text}
					</p>
					{loaded.problem.link ? (
						<Link
							className={cn(SECONDARY_ACTION, "mt-4 bg-background")}
							href={loaded.problem.link.href}
						>
							{loaded.problem.link.label}
						</Link>
					) : (
						<button
							className={cn(SECONDARY_ACTION, "mt-4 bg-background")}
							onClick={() => setAttempt((count) => count + 1)}
							type="button"
						>
							Try again
						</button>
					)}
				</div>
			)}
		</>
	);
}

function emptyArticle(id: string): ArticleForEditing {
	return {
		cover: null,
		id,
		markdown: "",
		published: false,
		savedAt: null,
		title: "",
	};
}

/**
 * The page of a new article. Its first save gives it an address of its own
 * (`/articles/<id>/edit`) without leaving the page. Back to that address
 * opens the saved article again, and a new link here starts a new one.
 */
function NewArticle() {
	const pathname = usePathname();
	const [desk, setDesk] = useState<{ id: string; saved: boolean } | null>(null);
	const seen = useRef<string | null>(null);

	useEffect(() => {
		const id = articleOfEditPath(pathname);
		const moved = seen.current !== pathname;
		seen.current = pathname;
		setDesk((now) => {
			if (id) {
				return now?.id === id ? now : { id, saved: true };
			}
			return now && !moved ? now : { id: newArticleId(), saved: false };
		});
	}, [pathname]);

	if (!desk) {
		return <EditorSkeleton />;
	}
	return desk.saved ? (
		<SavedArticle id={desk.id} key={desk.id} />
	) : (
		<ArticleEditor article={emptyArticle(desk.id)} key={desk.id} />
	);
}

/** The editor of one article, or of a new one without an id. */
export function ArticleDesk({ id }: { id?: string }) {
	return id ? <SavedArticle id={id} key={id} /> : <NewArticle />;
}
