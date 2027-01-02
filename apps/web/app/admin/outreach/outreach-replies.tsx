"use client";

import {
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Badge, StatusBadge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Label } from "@updatenight/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { useId, useState } from "react";
import { toast } from "sonner";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	markReplyHandledAction,
	type OutreachReply,
	previewReplyAction,
	sendReplyAction,
} from "./actions";
import {
	REPLY_CATEGORY_LABELS,
	REPLY_TEMPLATE_OPTIONS,
} from "./outreach-format";

// The API may ask for a second step before it does these.
const guarded = guardActions({
	markReplyHandledAction,
	previewReplyAction,
	sendReplyAction,
});

const MAX_REPLY_CHARS = 5000;
const URGENT = new Set(["angry", "legal", "opt-out", "where-from"]);

/** GTM's approved replies: fill one in, edit it, then send it. */
function ReplyComposer({
	onChanged,
	reply,
}: {
	onChanged: () => Promise<void>;
	reply: OutreachReply;
}) {
	const id = useId();
	const [templateId, setTemplateId] = useState<string>("R1");
	const [subject, setSubject] = useState<string | null>(null);
	const [body, setBody] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const { confirm, dialog } = useConfirm();

	const fill = async (next: string) => {
		setBusy(true);
		setError(null);
		try {
			const result = await guarded.previewReplyAction(reply.id, next);
			if (result.ok) {
				setSubject(result.subject ?? "");
				setBody(result.body ?? "");
			} else {
				setSubject(null);
				setError(result.error ?? "The reply could not be filled in.");
			}
		} catch {
			setError("The reply could not be filled in.");
		} finally {
			setBusy(false);
		}
	};

	const send = async () => {
		const confirmed = await confirm({
			title: `Send this reply to ${reply.fromMasked}?`,
			description: "It goes out at once from the outreach address.",
			actionLabel: "Send reply",
		});
		if (!confirmed) {
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const result = await guarded.sendReplyAction(reply.id, templateId, body);
			if (result.ok) {
				toast.success("Reply sent.");
				await onChanged();
			} else {
				setError(result.error ?? "The reply was not sent.");
			}
		} catch {
			setError("The reply was not sent.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="flex flex-col gap-3 border-border border-t pt-4">
			<Label htmlFor={`${id}-template`}>Answer with an approved reply</Label>
			<div className="flex flex-col gap-2 sm:flex-row">
				<NativeSelect
					className="w-full sm:w-80"
					disabled={busy}
					id={`${id}-template`}
					onChange={(event) => {
						setTemplateId(event.target.value);
						setSubject(null);
					}}
					value={templateId}
				>
					{REPLY_TEMPLATE_OPTIONS.map((option) => (
						<NativeSelectOption key={option.value} value={option.value}>
							{option.label}
						</NativeSelectOption>
					))}
				</NativeSelect>
				<Button
					disabled={busy}
					onClick={() => fill(templateId)}
					size="sm"
					type="button"
					variant="secondary"
				>
					Fill in
				</Button>
			</div>
			{subject !== null && (
				<>
					<p className="text-foreground/70 text-sm">Subject: {subject}</p>
					<Textarea
						aria-label="Reply text"
						className="min-h-40 text-sm"
						maxLength={MAX_REPLY_CHARS}
						onChange={(event) => setBody(event.target.value)}
						value={body}
					/>
					<div>
						<Button
							disabled={busy || body.trim() === ""}
							onClick={send}
							size="sm"
							type="button"
						>
							{busy ? "Sending" : "Send reply"}
						</Button>
					</div>
				</>
			)}
			{error && (
				<p className="text-destructive text-sm" role="alert">
					{error}
				</p>
			)}
			{dialog}
		</div>
	);
}

function ReplyRow({
	onChanged,
	reply,
	sendingAllowed,
}: {
	onChanged: () => Promise<void>;
	reply: OutreachReply;
	sendingAllowed: boolean;
}) {
	const [busy, setBusy] = useState(false);

	const markHandled = async () => {
		setBusy(true);
		try {
			const result = await guarded.markReplyHandledAction(reply.id);
			if (result.ok) {
				toast.success("Marked as handled.");
				await onChanged();
			} else {
				toast.error(result.error ?? "The reply was not marked as handled.");
			}
		} catch {
			toast.error("The reply was not marked as handled.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
			<div className="flex flex-wrap items-center gap-2">
				<Badge
					variant={URGENT.has(reply.category) ? "destructive" : "secondary"}
				>
					{REPLY_CATEGORY_LABELS[reply.category] ?? reply.category}
				</Badge>
				<span className="text-foreground text-sm">{reply.fromMasked}</span>
				{reply.needsPerson && !reply.handled && (
					<StatusBadge state="waiting">Needs a look</StatusBadge>
				)}
				{reply.handled && <StatusBadge state="good">Handled</StatusBadge>}
				<span className="ml-auto text-foreground/60 text-xs">
					<LocalTime
						fallback="Never"
						format="shortDateTime"
						value={reply.receivedAt}
					/>
				</span>
			</div>
			<p className="font-medium text-foreground text-sm">{reply.subject}</p>
			<p className="line-clamp-4 whitespace-pre-wrap break-words text-foreground/70 text-sm">
				{reply.text}
			</p>
			{reply.actions.length > 0 && (
				<p className="text-foreground/60 text-xs">
					Done at once: {reply.actions.join("; ")}.
				</p>
			)}
			{reply.needsPerson && !reply.handled && (
				<p className="text-foreground/70 text-sm">
					This came from an address we did not write to, and we could not tell
					which project it is about.
					{reply.held > 0 &&
						" The follow-ups above wait until you mark it handled."}{" "}
					If it is a no, first add the project's domain to the opt-outs.
				</p>
			)}
			{!reply.handled && (
				<div>
					<Button
						disabled={busy}
						onClick={markHandled}
						size="sm"
						variant="secondary"
					>
						Mark handled
					</Button>
				</div>
			)}
			{!reply.handled && sendingAllowed && (
				<ReplyComposer onChanged={onChanged} reply={reply} />
			)}
		</li>
	);
}

/** Replies from prospects, sorted on arrival; opt-outs are already applied. */
export function OutreachReplies({
	onChanged,
	replies,
	sendingAllowed,
}: {
	onChanged: () => Promise<void>;
	replies: OutreachReply[];
	sendingAllowed: boolean;
}) {
	const open = replies.filter((reply) => !reply.handled).length;
	return (
		<AdminSection
			description={
				sendingAllowed
					? `${open} waiting. Opt-outs, legal and angry replies suppress the sender and their domain as they arrive.`
					: `${open} waiting. Opt-outs, legal and angry replies suppress the sender and their domain as they arrive. Answering is off while nothing is being sent.`
			}
			title="Replies"
		>
			{replies.length === 0 ? (
				<EmptyState title="No replies yet" />
			) : (
				<AdminPanel>
					<ul className="flex flex-col divide-y divide-border">
						{replies.map((reply) => (
							<ReplyRow
								key={reply.id}
								onChanged={onChanged}
								reply={reply}
								sendingAllowed={sendingAllowed}
							/>
						))}
					</ul>
				</AdminPanel>
			)}
		</AdminSection>
	);
}
