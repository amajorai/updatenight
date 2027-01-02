"use client";

import {
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { StatusBadge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	type OutreachView,
	resumeOutreachAction,
	setKillSwitchAction,
} from "./actions";
import { plural } from "./outreach-format";

// The API may ask for a second step before it does these.
const guarded = guardActions({ resumeOutreachAction, setKillSwitchAction });

const RAMP_STEPS = 4;

function SetupRow({
	label,
	ok,
	value,
}: {
	label: string;
	ok: boolean;
	value: string;
}) {
	return (
		<div className="flex items-center justify-between gap-4 py-2.5">
			<dt className="text-foreground/70 text-sm">{label}</dt>
			<dd>
				<StatusBadge state={ok ? "good" : "off"}>{value}</StatusBadge>
			</dd>
		</div>
	);
}

function Stat({
	hint,
	label,
	value,
}: {
	hint?: ReactNode;
	label: string;
	value: ReactNode;
}) {
	return (
		<div className="flex min-w-0 flex-col gap-1">
			<span className="text-foreground/60 text-sm">{label}</span>
			<span className="font-medium text-[22px] text-foreground tabular-nums">
				{value}
			</span>
			{hint && <span className="text-foreground/60 text-xs">{hint}</span>}
		</div>
	);
}

function ResumeForm({ onChanged }: { onChanged: () => Promise<void> }) {
	const id = useId();
	const [note, setNote] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setBusy(true);
		setError(null);
		try {
			const result = await guarded.resumeOutreachAction(note);
			if (result.ok) {
				setNote("");
				toast.success("Sending resumed.");
				await onChanged();
			} else {
				setError(result.error ?? "Sending was not resumed.");
			}
		} catch {
			setError("Sending was not resumed.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<form className="flex flex-col gap-2" onSubmit={submit}>
			<Label htmlFor={id}>Who approved the resume, and why</Label>
			<div className="flex flex-col gap-2 sm:flex-row">
				<Input
					aria-invalid={error ? true : undefined}
					id={id}
					maxLength={500}
					minLength={3}
					onChange={(event) => setNote(event.target.value)}
					required
					value={note}
				/>
				<Button disabled={busy} size="sm" type="submit">
					{busy ? "Resuming" : "Resume sending"}
				</Button>
			</div>
			{error && (
				<p className="text-destructive text-sm" role="alert">
					{error}
				</p>
			)}
		</form>
	);
}

/** The kill switch, the pause and what the server has set up. */
export function OutreachSending({
	onChanged,
	view,
}: {
	onChanged: () => Promise<void>;
	view: OutreachView;
}) {
	const { setup, state } = view;
	const [busy, setBusy] = useState(false);
	const { confirm, dialog } = useConfirm();

	const switchTo = async (engaged: boolean) => {
		if (!engaged) {
			const confirmed = await confirm({
				title: "Turn the kill switch off?",
				description:
					"Real emails start going to prospects in the next send window, within the caps.",
				actionLabel: "Turn it off",
				destructive: true,
			});
			if (!confirmed) {
				return;
			}
		}
		setBusy(true);
		try {
			const result = await guarded.setKillSwitchAction(engaged);
			if (result.ok) {
				toast.success(
					engaged ? "Kill switch on. Nothing is sent." : "Kill switch off."
				);
				await onChanged();
			} else {
				toast.error(result.error ?? "The kill switch was not changed.");
			}
		} catch {
			toast.error("The kill switch was not changed.");
		} finally {
			setBusy(false);
		}
	};

	let switchAction: ReactNode = (
		<span className="text-foreground/60 text-sm">
			Stays on until the first send is approved
		</span>
	);
	if (state.sendingEnabled) {
		switchAction = (
			<Button
				disabled={busy}
				onClick={() => switchTo(true)}
				size="sm"
				variant="destructive"
			>
				Turn kill switch on
			</Button>
		);
	} else if (setup.sendingApproved) {
		switchAction = (
			<Button
				disabled={busy}
				onClick={() => switchTo(false)}
				size="sm"
				variant="secondary"
			>
				Turn kill switch off
			</Button>
		);
	}

	return (
		<AdminSection
			description="The kill switch stops every send at once: first emails, follow-ups and replies."
			title="Sending"
		>
			<AdminPanel className="flex flex-col gap-5">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div className="flex flex-col gap-1">
						<span className="font-medium text-[17px] text-foreground">
							Kill switch {state.sendingEnabled ? "off" : "on"}
						</span>
						<span className="text-foreground/60 text-sm">
							{state.sendingEnabled
								? "Emails may go when nothing else stops them."
								: "Nothing is sent."}
						</span>
					</div>
					{switchAction}
				</div>
				{state.paused && (
					<div className="flex flex-col gap-3 border-border border-t pt-5">
						<p className="text-foreground text-sm">
							Paused{" "}
							<LocalTime
								fallback="at an unknown time"
								format="shortDateTime"
								value={state.pausedAt}
							/>
							: {state.pauseReason ?? "no reason given"}. It stays paused until
							an admin resumes it.
						</p>
						<ResumeForm onChanged={onChanged} />
					</div>
				)}
				<dl className="flex flex-col divide-y divide-border border-border border-t">
					<SetupRow
						label="First send"
						ok={setup.sendingApproved}
						value={setup.sendingApproved ? "Approved" : "Not approved"}
					/>
					<SetupRow
						label="useSend server"
						ok={setup.usesend}
						value={setup.usesend ? "Set" : "Not set"}
					/>
					<SetupRow
						label="useSend webhook secret"
						ok={setup.webhookSecret}
						value={setup.webhookSecret ? "Set" : "Not set"}
					/>
					<SetupRow
						label="Opt-out link"
						ok={setup.optOutLink}
						value={setup.optOutLink ? "Set" : "Not set"}
					/>
					<SetupRow
						label="Replies through Cloudflare"
						ok={setup.inboundMail}
						value={setup.inboundMail ? "Set" : "Not set"}
					/>
					<SetupRow
						label="Reply inbox"
						ok={setup.inbox}
						value={setup.inbox ? "Set" : "Not set"}
					/>
					<SetupRow
						label="SES notification topics"
						ok={setup.snsTopics > 0}
						value={String(setup.snsTopics)}
					/>
					<SetupRow
						label="Send scheduler"
						ok={setup.scheduler}
						value={setup.scheduler ? "On" : "Off"}
					/>
				</dl>
			</AdminPanel>
			{dialog}
		</AdminSection>
	);
}

/** The caps and the numbers that pause sending on their own. */
export function OutreachCaps({ view }: { view: OutreachView }) {
	const { caps, health, state } = view;
	const bounceRate =
		health.sendsInWindow > 0
			? `${((health.bouncesInWindow / health.sendsInWindow) * 100).toFixed(1)}%`
			: "0%";
	return (
		<AdminSection
			description={`Ramp step ${Math.min(state.rampStep + 1, RAMP_STEPS)} of ${RAMP_STEPS}: ${plural(caps.dailyCap, "email")} a day, at most ${caps.segmentDayLimit} from one segment. Sending pauses itself on bounces over 2%, any complaint, or 2 angry replies in a day.`}
			title="Caps"
		>
			<AdminPanel className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
				<Stat label="Today" value={`${caps.today} / ${caps.dailyCap}`} />
				<Stat
					label="Last 24 hours"
					value={`${caps.last24h} / ${caps.per24h}`}
				/>
				<Stat label="Last 30 days" value={`${caps.last30d} / ${caps.per30d}`} />
				<Stat
					label="This year"
					value={`${caps.year.toLocaleString("en-GB")} / ${caps.perYear.toLocaleString("en-GB")}`}
				/>
				<Stat
					hint={plural(health.sendsInWindow, "recent send")}
					label="Bounces"
					value={`${health.bouncesInWindow} (${bounceRate})`}
				/>
				<Stat
					hint="Since the last resume"
					label="Complaints"
					value={health.complaintsSinceResume}
				/>
				<Stat
					hint="Today"
					label="Angry replies"
					value={health.angryRepliesToday}
				/>
				<Stat
					hint="Waiting for a first email"
					label="Queued"
					value={view.queuedTotal.toLocaleString("en-GB")}
				/>
			</AdminPanel>
		</AdminSection>
	);
}
