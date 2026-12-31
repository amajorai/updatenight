"use client";

import type {
	ToolRequestDraft,
	ToolRequestMatch,
	ToolRequestStatus,
} from "@updatenight/types/tool-request";
import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	requestTitle,
	type ToolRequestRow,
} from "@updatenight/ui/components/admin/requests/requests-columns";
import {
	AiCheck,
	DraftFields,
	EntryLink,
	LABEL,
	Section,
	startingDraft,
} from "@updatenight/ui/components/admin/requests/tool-request-review-parts";
import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Label } from "@updatenight/ui/components/label";
import { Textarea } from "@updatenight/ui/components/textarea";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import type { AdminActionResult } from "@updatenight/ui/lib/admin/action-result";
import {
	type DraftForm,
	draftForm,
	draftProblem,
	formDraft,
	STATUS_LABELS,
} from "@updatenight/ui/lib/admin/tool-requests";
import { useEffect, useState } from "react";

/** What approving answers: the live entry, or the listed one it repeats. */
export type ApproveResult = AdminActionResult & {
	duplicate?: ToolRequestMatch;
	entry?: ToolRequestMatch;
};

/** The app's decisions on one request. */
export interface ToolRequestReviewApi {
	approve: (
		id: string,
		input: { draft: ToolRequestDraft; force?: boolean }
	) => Promise<ApproveResult>;
	reject: (id: string, reason: string) => Promise<AdminActionResult>;
	reopen: (id: string) => Promise<AdminActionResult>;
	/** Runs the AI check again and answers the request's new AI fields. */
	rerunAi: (
		id: string
	) => Promise<AdminActionResult & { request?: Partial<ToolRequestRow> }>;
	saveDraft: (
		id: string,
		draft: ToolRequestDraft
	) => Promise<AdminActionResult>;
}

const REASON_MIN = 3;
const REASON_MAX = 300;

type ReviewMode = "decided" | "editing" | "rejecting";

function reviewMode(open: boolean, rejecting: boolean): ReviewMode {
	if (!open) {
		return "decided";
	}
	return rejecting ? "rejecting" : "editing";
}

/** The dialog's buttons for where the review stands. */
function ReviewActions({
	busy,
	duplicate,
	mode,
	onApprove,
	onBack,
	onReject,
	onReopen,
	onSave,
	onStartReject,
}: {
	busy: boolean;
	duplicate: boolean;
	mode: ReviewMode;
	onApprove: () => void;
	onBack: () => void;
	onReject: () => void;
	onReopen: () => void;
	onSave: () => void;
	onStartReject: () => void;
}) {
	return (
		<CredenzaFooter showCloseButton>
			{mode === "rejecting" && (
				<>
					<Button
						disabled={busy}
						onClick={onBack}
						type="button"
						variant="ghost"
					>
						Back
					</Button>
					<Button
						disabled={busy}
						onClick={onReject}
						type="button"
						variant="destructive"
					>
						Reject request
					</Button>
				</>
			)}
			{mode === "editing" && (
				<>
					<Button
						disabled={busy}
						onClick={onStartReject}
						type="button"
						variant="ghost"
					>
						Reject
					</Button>
					<Button
						disabled={busy}
						onClick={onSave}
						type="button"
						variant="secondary"
					>
						Save entry
					</Button>
					<Button disabled={busy} onClick={onApprove} type="button">
						{duplicate ? "Add anyway" : "Approve"}
					</Button>
				</>
			)}
			{mode === "decided" && (
				<Button
					disabled={busy}
					onClick={onReopen}
					type="button"
					variant="secondary"
				>
					Reopen
				</Button>
			)}
		</CredenzaFooter>
	);
}

export interface ToolRequestReviewDialogProps {
	api: ToolRequestReviewApi;
	/** The request shown after this one is decided, or null to close. */
	nextAfter: (id: string) => ToolRequestRow | null;
	onClose: () => void;
	/** The request moved to another one in the dialog. */
	onOpen: (row: ToolRequestRow) => void;
	/** A stored change of one request, for the grid. */
	onUpdate: (id: string, patch: Partial<ToolRequestRow>) => void;
	row: ToolRequestRow | null;
}

export function ToolRequestReviewDialog({
	api,
	nextAfter,
	onClose,
	onOpen,
	onUpdate,
	row,
}: ToolRequestReviewDialogProps) {
	const { notify } = useAdminKit();
	const [form, setForm] = useState<DraftForm | null>(null);
	const [rejecting, setRejecting] = useState(false);
	const [reason, setReason] = useState("");
	const [duplicate, setDuplicate] = useState<ToolRequestMatch | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const rowId = row?._id;

	// A new request in the dialog starts from its own draft.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the request changes
	useEffect(() => {
		setForm(row ? draftForm(startingDraft(row)) : null);
		setRejecting(false);
		setReason("");
		setDuplicate(null);
		setError(null);
	}, [rowId]);

	if (!(row && form)) {
		return null;
	}
	const current = row;
	const status = current.status as ToolRequestStatus;
	const open = status === "pending" || status === "reviewed";
	const problem = draftProblem(form);

	async function run(
		task: () => Promise<AdminActionResult>,
		fallback: string
	): Promise<boolean> {
		setBusy(true);
		setError(null);
		try {
			const result = await task();
			if (!result.ok) {
				setError(result.error ?? fallback);
				return false;
			}
			return true;
		} catch {
			setError(fallback);
			return false;
		} finally {
			setBusy(false);
		}
	}

	function moveOn(message: string) {
		notify.success(message);
		const next = nextAfter(current._id);
		if (next) {
			onOpen(next);
		} else {
			onClose();
		}
	}

	async function approve(force: boolean) {
		if (problem) {
			setError(problem);
			return;
		}
		const draft = formDraft(form as DraftForm);
		let answer: ApproveResult | null = null;
		const ok = await run(async () => {
			answer = await api.approve(current._id, { draft, force });
			return answer;
		}, "Approving failed.");
		const result = answer as ApproveResult | null;
		if (!ok) {
			setDuplicate(result?.duplicate ?? null);
			return;
		}
		onUpdate(current._id, {
			status: "approved",
			draft,
			entry: result?.entry ?? null,
			rejectionReason: null,
			decidedAt: new Date().toISOString(),
		});
		moveOn(`${draft.name} is in the directory.`);
	}

	async function reject() {
		const text = reason.trim();
		if (text.length < REASON_MIN) {
			setError("Say why, so the person who asked knows.");
			return;
		}
		const ok = await run(
			() => api.reject(current._id, text),
			"Rejecting failed."
		);
		if (ok) {
			onUpdate(current._id, {
				status: "rejected",
				rejectionReason: text,
				decidedAt: new Date().toISOString(),
			});
			moveOn("Request rejected.");
		}
	}

	async function saveDraft() {
		if (problem) {
			setError(problem);
			return;
		}
		const draft = formDraft(form as DraftForm);
		const ok = await run(
			() => api.saveDraft(current._id, draft),
			"Saving failed."
		);
		if (ok) {
			onUpdate(current._id, { draft });
			notify.success("Entry saved.");
		}
	}

	async function reopen() {
		const ok = await run(() => api.reopen(current._id), "Reopening failed.");
		if (ok) {
			onUpdate(current._id, {
				status: "pending",
				entry: null,
				rejectionReason: null,
				decidedAt: null,
			});
			notify.success("Back in the queue.");
		}
	}

	async function rerunAi() {
		let fresh: Partial<ToolRequestRow> | undefined;
		const ok = await run(async () => {
			const result = await api.rerunAi(current._id);
			fresh = result.request;
			return result;
		}, "The AI check could not start.");
		if (ok && fresh) {
			onUpdate(current._id, fresh);
			if (fresh.draft) {
				setForm(draftForm(fresh.draft));
			}
		}
	}

	const asker = current.requester?.name || current.requester?.email;

	return (
		<Credenza
			onOpenChange={(next) => {
				if (!next) {
					onClose();
				}
			}}
			open
		>
			<CredenzaContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
				<CredenzaHeader>
					<CredenzaTitle>{requestTitle(current)}</CredenzaTitle>
					<CredenzaDescription>
						{STATUS_LABELS[status] ?? status}
						{current.priority ? ", fast-tracked" : ""}.{" "}
						<a
							className="break-all"
							href={current.url}
							rel="noopener noreferrer"
							target="_blank"
						>
							{current.url}
						</a>
					</CredenzaDescription>
				</CredenzaHeader>

				<div className="flex flex-col gap-5">
					<AiCheck
						busy={busy}
						onRerun={status === "pending" ? rerunAi : undefined}
						row={current}
					/>

					{open && current.match && (
						<p className="rounded-2xl bg-sky-500/10 px-3 py-2 text-sm">
							Looks like <EntryLink entry={current.match} />, already in the
							directory.
						</p>
					)}
					{status === "approved" && current.entry && (
						<p className="rounded-2xl bg-emerald-500/10 px-3 py-2 text-sm">
							Live as <EntryLink entry={current.entry} />.
						</p>
					)}
					{status === "rejected" && current.rejectionReason && (
						<p className="rounded-2xl bg-foreground/[0.04] px-3 py-2 text-sm">
							Rejected: {current.rejectionReason}
						</p>
					)}

					<Section title="Request">
						<dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
							<dt className="text-muted-foreground">Asked by</dt>
							<dd className="min-w-0 truncate">
								{asker ?? "Unknown account"}
								{current.requester?.name && current.requester.email
									? ` (${current.requester.email})`
									: ""}
							</dd>
							<dt className="text-muted-foreground">Sent</dt>
							<dd>
								<LocalTime format="dateTime" value={current.createdAt} />
							</dd>
							{current.note && (
								<>
									<dt className="text-muted-foreground">Note</dt>
									<dd className="whitespace-pre-wrap">{current.note}</dd>
								</>
							)}
						</dl>
					</Section>

					{open && !rejecting && <DraftFields form={form} onChange={setForm} />}

					{open && rejecting && (
						<div className="flex flex-col gap-1">
							<Label className={LABEL} htmlFor="tr-reason">
								Why it is not added. The person who asked sees this.
							</Label>
							<Textarea
								autoFocus
								id="tr-reason"
								maxLength={REASON_MAX}
								onChange={(e) => setReason(e.target.value)}
								value={reason}
							/>
						</div>
					)}

					{error && (
						<p
							className="rounded-2xl bg-destructive/10 px-3 py-2 text-destructive text-sm"
							role="alert"
						>
							{error}
							{duplicate && (
								<>
									{" "}
									See <EntryLink entry={duplicate} />.
								</>
							)}
						</p>
					)}
				</div>

				<ReviewActions
					busy={busy}
					duplicate={Boolean(duplicate)}
					mode={reviewMode(open, rejecting)}
					onApprove={() => approve(Boolean(duplicate))}
					onBack={() => {
						setRejecting(false);
						setError(null);
					}}
					onReject={reject}
					onReopen={reopen}
					onSave={saveDraft}
					onStartReject={() => {
						setRejecting(true);
						setError(null);
						setDuplicate(null);
					}}
				/>
			</CredenzaContent>
		</Credenza>
	);
}
