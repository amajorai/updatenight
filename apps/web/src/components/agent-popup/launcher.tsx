"use client";

import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@updatenight/ui/components/tooltip";
import { X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import {
	lazy,
	Suspense,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { UpdateNightMark } from "@/src/components/share/un-mark";
import { isBarePage } from "@/src/lib/nav";
import { useShellPathname } from "@/src/lib/page-under-dialog";
import { useViewer } from "@/src/lib/use-viewer";
import type { AgentTab } from "./agent-popup";
import { usePageSelectionWatch } from "./page-selection";
import { useAskedQuestions } from "./use-asked";
import "./agent-popup.css";

// The chat, its renderer and the AI SDK load on the first open only.
const AgentPopup = lazy(() => import("./agent-popup"));

/** The attribute the Toaster reads to lift toasts above the launcher. */
export const LAUNCHER_BODY_ATTRIBUTE = "data-agent-launcher";

/**
 * Opens the popup for a link with ?agent=open (or ?agent=history or
 * ?agent=activity), then
 * takes the parameter off the address so a reload does not open it again.
 * Kept apart so reading the address needs no Suspense around the shell.
 */
function AgentQueryOpener({ onOpen }: { onOpen: (tab: AgentTab) => void }) {
	const params = useSearchParams();
	const want = params?.get("agent");

	useEffect(() => {
		if (want !== "open" && want !== "history" && want !== "activity") {
			return;
		}
		const url = new URL(window.location.href);
		url.searchParams.delete("agent");
		window.history.replaceState(
			window.history.state,
			"",
			`${url.pathname}${url.search}${url.hash}`
		);
		onOpen(want === "open" ? "chat" : want);
	}, [onOpen, want]);

	return null;
}

/**
 * The round Update Night button at the bottom right of every signed-in page,
 * the admin's pages for admins only.
 * It opens the agent popup, spins a thin ring while the agent works and
 * shows the accent dot while a change waits for approval.
 */
export function AgentLauncher({ signedInHint }: { signedInHint: boolean }) {
	const pathname = useShellPathname();
	const { signedIn, viewer } = useViewer(signedInHint);
	const shown =
		signedIn &&
		(!pathname.startsWith("/admin") || viewer?.role === "admin") &&
		!isBarePage(pathname);
	const [open, setOpen] = useState(false);
	const [loaded, setLoaded] = useState(false);
	const [state, setState] = useState({ waiting: false, working: false });
	const [tabRequest, setTabRequest] = useState<{
		at: number;
		tab: AgentTab;
	} | null>(null);
	const button = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		if (!shown) {
			return;
		}
		document.body.setAttribute(LAUNCHER_BODY_ATTRIBUTE, "");
		return () => document.body.removeAttribute(LAUNCHER_BODY_ATTRIBUTE);
	}, [shown]);

	usePageSelectionWatch(shown);

	const openTo = useCallback((tab: AgentTab) => {
		setLoaded(true);
		setOpen(true);
		setTabRequest({ at: Date.now(), tab });
	}, []);

	// A question from the composer dock opens the chat, which sends it.
	const { asked, onSent } = useAskedQuestions(shown, () => openTo("chat"));

	const changeOpen = useCallback((next: boolean) => {
		setOpen(next);
		if (!next) {
			button.current?.focus({ preventScroll: true });
		}
	}, []);

	const onActivity = useCallback(
		(next: { waiting: boolean; working: boolean }) => {
			setState((current) =>
				current.waiting === next.waiting && current.working === next.working
					? current
					: next
			);
		},
		[]
	);

	if (!shown) {
		return null;
	}

	return (
		<>
			<Suspense fallback={null}>
				<AgentQueryOpener onOpen={openTo} />
			</Suspense>
			<Tooltip>
				<TooltipTrigger
					render={
						<button
							aria-expanded={open}
							aria-haspopup="dialog"
							aria-label="Ask Update Night"
							className="un-agent-launcher flex size-[52px] items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_10px_30px_-8px_rgb(0_0_0/0.45)] outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-95"
							data-open={open}
							data-testid="agent-launcher"
							data-waiting={state.waiting}
							data-working={state.working}
							onClick={() => {
								setLoaded(true);
								changeOpen(!open);
							}}
							ref={button}
							type="button"
						/>
					}
				>
					<span aria-hidden="true" className="un-agent-launcher-icon">
						<UpdateNightMark className="un-agent-mark" />
						<X className="un-agent-x" strokeWidth={2.25} />
					</span>
					{state.working ? (
						<svg
							aria-hidden="true"
							className="un-agent-working"
							viewBox="0 0 60 60"
						>
							<circle
								cx="30"
								cy="30"
								fill="none"
								r="29"
								stroke="currentColor"
								strokeDasharray="44 140"
								strokeLinecap="round"
								strokeWidth="2"
							/>
						</svg>
					) : null}
					{state.waiting ? (
						<span aria-hidden="true" className="un-agent-dot" />
					) : null}
				</TooltipTrigger>
				<TooltipContent side="left">Ask Update Night</TooltipContent>
			</Tooltip>
			{loaded ? (
				<Suspense fallback={null}>
					<AgentPopup
						asked={asked}
						onActivity={onActivity}
						onAsked={onSent}
						onOpenChange={changeOpen}
						open={open}
						tabRequest={tabRequest}
					/>
				</Suspense>
			) : null}
		</>
	);
}
