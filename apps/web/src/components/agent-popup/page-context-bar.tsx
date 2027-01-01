"use client";

import { UserMessage } from "@updatenight/ui/components/agent-elements/user-message";
import type { UIMessage } from "ai";
import { FileText, Plus, TextQuote, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useShellPathname } from "@/src/lib/page-under-dialog";
import { MessagePictures } from "./chat-pictures";
import {
	type AgentPage,
	agentPagePath,
	agentPageTitle,
	pageContextOf,
	pageContextParts,
} from "./page-context";
import { clearPageSelection, usePageSelection } from "./page-selection";

/** The document's title, followed as pages set their own. */
function useDocumentTitle(): string {
	const [title, setTitle] = useState(() => document.title);
	useEffect(() => {
		const read = () => setTitle(document.title);
		read();
		const observer = new MutationObserver(read);
		observer.observe(document.head, {
			characterData: true,
			childList: true,
			subtree: true,
		});
		return () => observer.disconnect();
	}, []);
	return title;
}

interface PageContextState {
	page: AgentPage | null;
	quote: string | null;
	selection: string;
	setQuote: (quote: string | null) => void;
	setShared: (shared: boolean) => void;
	shared: boolean;
}

const PageContext = createContext<PageContextState | null>(null);
export const PageContextProvider = PageContext.Provider;

/**
 * The page the chat is told about. It follows navigation; taken off, it
 * stays off until the member opens another page or adds it again. `take`
 * gives the parts of the next question and lets go of its quote.
 */
export function usePageContext() {
	const pathname = useShellPathname();
	const params = useSearchParams();
	const documentTitle = useDocumentTitle();
	const selection = usePageSelection();
	const path = agentPagePath(pathname, params);
	const [offPath, setOffPath] = useState<string | null>(null);
	const [quote, setQuote] = useState<string | null>(null);
	const lastPathname = useRef(pathname);
	const title = path ? agentPageTitle(documentTitle, path) : "";
	const shared = path !== null && offPath !== pathname;

	// biome-ignore lint/correctness/useExhaustiveDependencies: another page ends the choice made on the last one
	useEffect(() => {
		setOffPath(null);
		// The chat loads when it is first opened: what was selected before that
		// is on this page.
		if (lastPathname.current !== pathname) {
			lastPathname.current = pathname;
			clearPageSelection();
		}
	}, [pathname]);

	const state = useMemo<PageContextState>(
		() => ({
			page: path ? { path, title } : null,
			quote,
			selection,
			setQuote,
			setShared: (next) => setOffPath(next ? null : pathname),
			shared,
		}),
		[path, pathname, quote, selection, shared, title]
	);
	const take = useCallback(() => {
		setQuote(null);
		clearPageSelection();
		return pageContextParts(state);
	}, [state]);
	return { state, take };
}

const chip =
	"inline-flex h-8 min-w-0 max-w-full items-center gap-1.5 rounded-full text-[13px] outline-none";
const addChip = `${chip} px-2.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring`;
const removeButton =
	"flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** Above the field: what goes along with the next question. */
export function PageContextBar() {
	const context = useContext(PageContext);
	if (!context?.page) {
		return null;
	}
	const { page, quote, selection, setQuote, setShared, shared } = context;
	return (
		<div className="flex flex-col items-start gap-1 pb-2">
			{quote ? (
				<div className="flex w-full items-start gap-1 rounded-[14px] bg-muted/60 py-1 pr-1 pl-3">
					{/* The padding is around the clamped text: on it, the next line shows. */}
					<div className="min-w-0 flex-1 py-1.5">
						<p className="line-clamp-2 text-[13px] text-muted-foreground leading-[1.4]">
							<span className="sr-only">Quote: </span>
							{quote}
						</p>
					</div>
					<button
						aria-label="Remove the quote"
						className={removeButton}
						onClick={() => setQuote(null)}
						type="button"
					>
						<X aria-hidden="true" className="size-3.5" />
					</button>
				</div>
			) : null}
			<div className="flex max-w-full flex-wrap items-center gap-1">
				{shared ? (
					<span
						className={`${chip} bg-muted pl-2.5 text-foreground`}
						data-testid="agent-page-chip"
					>
						<FileText
							aria-hidden="true"
							className="size-3.5 shrink-0 text-muted-foreground"
						/>
						<span className="sr-only">The chat can read this page: </span>
						<span className="truncate">{page.title}</span>
						<button
							aria-label="Ask without this page"
							className={removeButton}
							onClick={() => setShared(false)}
							type="button"
						>
							<X aria-hidden="true" className="size-3.5" />
						</button>
					</span>
				) : (
					<button
						className={addChip}
						onClick={() => setShared(true)}
						type="button"
					>
						<Plus aria-hidden="true" className="size-3.5 shrink-0" />
						Add this page
					</button>
				)}
				{selection && selection !== quote ? (
					<button
						className={addChip}
						onClick={() => setQuote(selection)}
						type="button"
					>
						<TextQuote aria-hidden="true" className="size-3.5 shrink-0" />
						Quote selected text
					</button>
				) : null}
			</div>
		</div>
	);
}

/** A question with its page, its quote and its pictures above it. */
export function PopupUserMessage(props: {
	className?: string;
	message: UIMessage;
}) {
	const context = pageContextOf(props.message);
	return (
		<div className="flex flex-col gap-1">
			{context ? (
				<div className="ms-[70px] flex flex-col items-end gap-1 text-[13px] text-muted-foreground">
					{context.quote ? (
						<blockquote className="max-w-full rounded-[14px] bg-muted/60 px-3 py-1.5 leading-[1.4]">
							<p className="line-clamp-3">{context.quote}</p>
						</blockquote>
					) : null}
					{context.shared === false ? null : (
						<Link
							className="inline-flex max-w-full items-center gap-1.5 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
							href={context.path}
						>
							<FileText aria-hidden="true" className="size-3.5 shrink-0" />
							<span className="sr-only">Asked on </span>
							<span className="truncate">{context.title}</span>
						</Link>
					)}
				</div>
			) : null}
			<MessagePictures message={props.message} />
			<UserMessage {...props} />
		</div>
	);
}
