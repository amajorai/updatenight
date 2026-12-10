"use client";

import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { Spinner } from "@updatenight/ui/components/spinner";
import { cn } from "@updatenight/ui/lib/utils";
import {
	Check,
	Clock,
	Pencil,
	Plus,
	Trash2,
	Undo2,
	UserRound,
	X,
} from "lucide-react";
import {
	createContext,
	type KeyboardEvent,
	type ReactNode,
	useContext,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import { TimeAgo } from "@/src/components/time-ago";
import {
	type ActionChange,
	type ActionKind,
	type ActionResult,
	cardState,
	type PendingAction,
	type SettledAction,
	type SettledStore,
	type SettledTone,
	settledLine,
	settleFromResult,
} from "./agent-actions";
import { AgentApiError, decideAction, undoActivity } from "./agent-api";

export interface AgentActionsContextValue {
	/** Tell the model what the member chose, as a message it reads. */
	reportResult: (action: PendingAction, result: ActionResult) => void;
	settle: (actionId: string, settled: SettledAction) => void;
	settled: SettledStore;
}

export const AgentActionsContext =
	createContext<AgentActionsContextValue | null>(null);

/** Pills of the card and the activity rows, 32px high. */
export const pill =
	"inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 font-medium text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60 [&_svg]:size-3.5";

const KIND_ICONS: Record<ActionKind, ReactNode> = {
	account: <UserRound strokeWidth={2.25} />,
	create: <Plus strokeWidth={2.5} />,
	delete: <Trash2 strokeWidth={2.25} />,
	update: <Pencil strokeWidth={2.25} />,
};

/** The approve button of a kind that asks once more before it acts. */
const APPROVE_LABELS: Partial<Record<ActionKind, string>> = {
	account: "Change…",
	delete: "Delete…",
};

const TONE_ICONS: Record<SettledTone, ReactNode> = {
	cancelled: <X strokeWidth={2.5} />,
	done: <Check strokeWidth={2.5} />,
	expired: <Clock strokeWidth={2.25} />,
	undone: <Undo2 strokeWidth={2.25} />,
};

/** The 28px round state chip, the same as the toasts. */
export function ActionChip({
	kind,
	tone,
}: {
	kind?: ActionKind;
	tone?: SettledTone;
}) {
	const waiting = kind === "delete" && !tone ? "destructive" : "neutral";
	const look = tone === "done" ? "success" : waiting;
	return (
		<span
			aria-hidden="true"
			className="un-agent-chip flex size-7 shrink-0 items-center justify-center rounded-full [&_svg]:size-4"
			data-look={look}
		>
			{tone ? TONE_ICONS[tone] : KIND_ICONS[kind ?? "update"]}
		</span>
	);
}

/** Long values clamp to four lines with "Show all". */
function ClampedValue({
	children,
	className,
}: {
	children: string;
	className?: string;
}) {
	const ref = useRef<HTMLSpanElement>(null);
	const [open, setOpen] = useState(false);
	const [long, setLong] = useState(false);

	// biome-ignore lint/correctness/useExhaustiveDependencies: measured again when the text changes
	useLayoutEffect(() => {
		const node = ref.current;
		if (node && !open) {
			setLong(node.scrollHeight > node.clientHeight + 1);
		}
	}, [children, open]);

	return (
		<span className="block min-w-0">
			<span
				className={cn(
					"block whitespace-pre-wrap break-words",
					!open && "line-clamp-4",
					className
				)}
				ref={ref}
			>
				{children}
			</span>
			{long ? (
				<button
					className="mt-1 rounded-sm font-medium text-[13px] text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
					onClick={() => setOpen((value) => !value)}
					type="button"
				>
					{open ? "Show less" : "Show all"}
				</button>
			) : null}
		</span>
	);
}

function ChangeRows({ changes }: { changes: ActionChange[] }) {
	if (changes.length === 0) {
		return null;
	}
	return (
		<div className="flex flex-col gap-2">
			<p className="text-[13px] text-muted-foreground">What will change</p>
			<dl className="flex flex-col gap-2">
				{changes.map((change) => (
					<div className="flex flex-col gap-0.5" key={change.label}>
						<dt className="text-[13px] text-muted-foreground">
							{change.label}
						</dt>
						<dd className="flex flex-col gap-0.5 text-[14px]">
							{change.before !== undefined && change.before !== "" ? (
								<ClampedValue className="text-muted-foreground line-through">
									{change.before}
								</ClampedValue>
							) : null}
							<ClampedValue className="text-foreground">
								{change.after}
							</ClampedValue>
						</dd>
					</div>
				))}
			</dl>
		</div>
	);
}

/** The same rows as plain lines, for the confirm dialog's description. */
function ChangePreview({ action }: { action: PendingAction }) {
	return (
		<span className="mt-1 block text-left">
			{action.changes.map((change) => (
				<span className="block" key={change.label}>
					<span className="text-muted-foreground">{change.label}: </span>
					<span className="line-clamp-3 text-foreground">{change.after}</span>
				</span>
			))}
			{action.kind === "delete" && !action.undo ? (
				<span className="mt-2 block">This can't be undone.</span>
			) : null}
		</span>
	);
}

/** Re-renders once the action's expiry passes, so the line can take over. */
function useExpiryTick(action: PendingAction, pending: boolean) {
	const [, setTick] = useState(0);
	useEffect(() => {
		if (!(pending && action.expiresAt)) {
			return;
		}
		const wait = Date.parse(action.expiresAt) - Date.now();
		if (wait <= 0 || wait > 2_147_000_000) {
			return;
		}
		const timer = setTimeout(() => setTick((tick) => tick + 1), wait + 50);
		return () => clearTimeout(timer);
	}, [action.expiresAt, pending]);
}

function SettledRow({
	action,
	settled,
}: {
	action: PendingAction;
	settled: SettledAction;
}) {
	const context = useContext(AgentActionsContext);
	const [undoing, setUndoing] = useState(false);
	const line = settledLine(settled, action);

	const undo = async () => {
		if (!line.undoId || undoing) {
			return;
		}
		setUndoing(true);
		try {
			await undoActivity(line.undoId);
			context?.settle(action.actionId, {
				...settled,
				at: new Date().toISOString(),
				status: "undone",
				undoId: undefined,
			});
		} catch (error) {
			toast.error(
				error instanceof AgentApiError ? error.message : "Couldn't undo that."
			);
		} finally {
			setUndoing(false);
		}
	};

	return (
		<div
			className="flex min-h-11 items-center gap-2.5 rounded-[calc(var(--radius)+6px)] bg-muted px-3 py-2"
			data-testid="agent-settled-line"
			role="status"
		>
			<ActionChip tone={line.tone} />
			<p className="min-w-0 flex-1 truncate text-[14px]">{line.text}</p>
			{line.tone === "done" || line.tone === "undone" ? (
				<TimeAgo
					className="text-[13px] text-muted-foreground"
					value={settled.at}
				/>
			) : null}
			{line.undoId ? (
				<button
					className={cn(
						pill,
						"bg-background text-foreground hover:bg-background/70"
					)}
					disabled={undoing}
					onClick={undo}
					type="button"
				>
					{undoing ? <Spinner /> : null}
					Undo
				</button>
			) : null}
		</div>
	);
}

/**
 * The approve card of one write, inline where the tool call sits. Its action
 * id is spent by the first answer: after that, and after a reload, only the
 * settled line shows. Deletes and account changes take a second step in the
 * site's confirm dialog.
 */
export function ApproveCard({ action }: { action: PendingAction }) {
	const context = useContext(AgentActionsContext);
	const { confirm, dialog } = useConfirm();
	const [busy, setBusy] = useState<"approve" | "cancel" | null>(null);
	const spent = useRef(false);
	const stored = context?.settled[action.actionId];
	const state = cardState(action, stored, Date.now());
	useExpiryTick(action, state.phase === "pending");

	if (state.phase === "settled") {
		return <SettledRow action={action} settled={state.settled} />;
	}

	const strong = action.kind === "delete" || action.kind === "account";

	const decide = async (decision: "approve" | "cancel") => {
		if (spent.current) {
			return;
		}
		spent.current = true;
		setBusy(decision);
		try {
			const result = await decideAction(action.actionId, decision);
			context?.settle(action.actionId, settleFromResult(result, Date.now()));
			context?.reportResult(action, result);
		} catch (error) {
			spent.current = false;
			toast.error(
				error instanceof AgentApiError
					? error.message
					: "Couldn't reach Update Night. Try again."
			);
		} finally {
			setBusy(null);
		}
	};

	const approve = async () => {
		if (!strong) {
			await decide("approve");
			return;
		}
		const ok = await confirm({
			actionLabel: action.kind === "delete" ? "Delete" : "Change",
			description: <ChangePreview action={action} />,
			destructive: action.kind === "delete",
			title: action.title,
		});
		if (ok) {
			await decide("approve");
		}
	};

	// Enter approves only from inside the card, never a delete or an
	// account change, and never over a focused button of its own.
	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (
			event.key !== "Enter" ||
			strong ||
			busy ||
			event.target instanceof HTMLButtonElement
		) {
			return;
		}
		event.preventDefault();
		decide("approve");
	};

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: Enter approves while focus is in the card
		<section
			aria-label={action.title}
			className="flex flex-col gap-3 rounded-[calc(var(--radius)+6px)] bg-muted px-4 py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
			data-kind={action.kind}
			data-testid="agent-approve-card"
			onKeyDown={onKeyDown}
			// biome-ignore lint/a11y/noNoninteractiveTabindex: the card takes focus so Enter can approve
			tabIndex={0}
		>
			<div className="flex items-center gap-2.5">
				<ActionChip kind={action.kind} />
				<h3 className="min-w-0 font-medium text-[14px] leading-snug">
					{action.title}
				</h3>
			</div>
			<ChangeRows changes={action.changes} />
			<div className="flex items-center justify-end gap-2">
				<button
					className={cn(
						pill,
						"bg-background text-foreground hover:bg-background/70"
					)}
					disabled={busy !== null}
					onClick={() => decide("cancel")}
					type="button"
				>
					{busy === "cancel" ? <Spinner /> : null}
					Cancel
				</button>
				<button
					className={cn(
						pill,
						action.kind === "delete"
							? "bg-destructive/14 text-destructive hover:bg-destructive/20"
							: "bg-primary text-primary-foreground hover:bg-primary/85"
					)}
					disabled={busy !== null}
					onClick={approve}
					type="button"
				>
					{busy === "approve" ? <Spinner /> : null}
					{APPROVE_LABELS[action.kind] ?? "Approve"}
				</button>
			</div>
			{dialog}
		</section>
	);
}
