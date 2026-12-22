"use client";

import {
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Badge } from "@updatenight/ui/components/badge";
import { EmptyState } from "@updatenight/ui/components/empty";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import type { OutreachEvent, OutreachRejected, OutreachSend } from "./actions";
import { SEGMENT_LABELS, SEND_STATUS_TONE } from "./outreach-format";

const KIND_LABELS: Record<string, string> = {
	first: "First email",
	followup: "Follow-up",
	reply: "Reply",
};

function statusVariant(
	status: string
): "destructive" | "outline" | "secondary" {
	const tone = SEND_STATUS_TONE[status] ?? "plain";
	if (tone === "bad") {
		return "destructive";
	}
	return tone === "good" ? "secondary" : "outline";
}

/** Every email the pipeline has sent, newest first. */
export function OutreachSends({ sends }: { sends: OutreachSend[] }) {
	return (
		<AdminSection
			description="Newest first, with the latest delivery status from useSend."
			title="Sends"
		>
			{sends.length === 0 ? (
				<EmptyState title="Nothing has been sent" />
			) : (
				<AdminPanel>
					<ul className="flex flex-col divide-y divide-border">
						{sends.map((send) => (
							<li
								className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
								key={send.id}
							>
								<div className="flex flex-wrap items-center gap-2">
									<span className="break-all text-foreground text-sm">
										{send.toMasked}
									</span>
									<Badge variant={statusVariant(send.status)}>
										{send.status}
									</Badge>
									<span className="ml-auto text-foreground/55 text-xs">
										<LocalTime
											fallback="Never"
											format="shortDateTime"
											value={send.sentAt}
										/>
									</span>
								</div>
								<p className="text-foreground/80 text-sm">{send.subject}</p>
								<p className="text-foreground/55 text-xs">
									{KIND_LABELS[send.kind] ?? send.kind},{" "}
									{SEGMENT_LABELS[send.segment] ?? send.segment},{" "}
									{send.templateId}
								</p>
							</li>
						))}
					</ul>
				</AdminPanel>
			)}
		</AdminSection>
	);
}

/** Candidates that failed a check and were never queued. */
export function OutreachRejectedList({
	rejected,
}: {
	rejected: OutreachRejected[];
}) {
	if (rejected.length === 0) {
		return null;
	}
	return (
		<AdminSection
			description="Candidates that failed a check. They are never emailed."
			title="Rejected"
		>
			<AdminPanel>
				<ul className="flex flex-col divide-y divide-border">
					{rejected.map((target) => (
						<li
							className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
							key={target.id}
						>
							<div className="flex flex-wrap items-center gap-2">
								<span className="font-medium text-foreground text-sm">
									{target.project}
								</span>
								<span className="break-all text-foreground/55 text-sm">
									{target.emailMasked}
								</span>
							</div>
							<p className="text-foreground/70 text-sm">
								{target.rejectReason ?? "Failed a check"}
							</p>
						</li>
					))}
				</ul>
			</AdminPanel>
		</AdminSection>
	);
}

/** What the pipeline and admins did, newest first. */
export function OutreachLog({ events }: { events: OutreachEvent[] }) {
	return (
		<AdminSection
			description="Pauses, kill switch changes, finder runs and imports."
			title="Log"
		>
			{events.length === 0 ? (
				<EmptyState title="Nothing logged yet" />
			) : (
				<AdminPanel>
					<ul className="flex flex-col divide-y divide-border">
						{events.map((event) => (
							<li
								className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
								key={`${event.at}:${event.type}:${event.detail}`}
							>
								<div className="flex flex-wrap items-center gap-2">
									<Badge variant="outline">{event.type}</Badge>
									<span className="ml-auto text-foreground/55 text-xs">
										<LocalTime
											fallback="Never"
											format="shortDateTime"
											value={event.at}
										/>
									</span>
								</div>
								<p className="break-words text-foreground/80 text-sm">
									{event.detail}
								</p>
							</li>
						))}
					</ul>
				</AdminPanel>
			)}
		</AdminSection>
	);
}
