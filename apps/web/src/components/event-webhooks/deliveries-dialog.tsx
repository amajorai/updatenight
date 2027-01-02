"use client";

import {
	EVENT_WEBHOOK_LABELS,
	type EventWebhookDeliveryStatus,
	type EventWebhookDeliveryView,
	type MyEventWebhook,
} from "@updatenight/types/event-webhooks";
import { StatusBadge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import type { BadgeState } from "@updatenight/ui/lib/badge-classes";
import { useCallback, useEffect, useState } from "react";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";
import {
	deliveryAnswer,
	loadEventWebhookDeliveries,
} from "@/src/lib/event-webhooks";

const STATUS: Record<
	EventWebhookDeliveryStatus,
	{ label: string; state: BadgeState }
> = {
	delivered: { label: "Delivered", state: "good" },
	failed: { label: "Failed", state: "bad" },
	pending: { label: "Waiting", state: "waiting" },
};

const ROW = "flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0";

export function DeliveryRow({
	delivery,
}: {
	delivery: EventWebhookDeliveryView;
}) {
	const { label, state } = STATUS[delivery.status];
	return (
		<li className={ROW}>
			<div className="min-w-0">
				<p className="text-[13.5px] text-foreground leading-5">
					{EVENT_WEBHOOK_LABELS[delivery.event]}
				</p>
				<p className="mt-1 text-muted-foreground text-xs">
					<LocalTime format="shortDateTime" value={delivery.createdAt} />
					{" · "}
					{deliveryAnswer(delivery)}
				</p>
				{delivery.nextTryAt && delivery.attempts > 0 && (
					<p className="mt-0.5 text-muted-foreground text-xs">
						Next try{" "}
						<LocalTime format="shortDateTime" value={delivery.nextTryAt} />
					</p>
				)}
			</div>
			<StatusBadge state={state}>{label}</StatusBadge>
		</li>
	);
}

/** A sample at the usual length, only measured by the skeleton. */
const SAMPLE: EventWebhookDeliveryView = {
	attempts: 1,
	createdAt: "2026-01-01T00:00:00.000Z",
	event: "entry.published",
	eventId: "",
	id: "",
	nextTryAt: null,
	responseCode: 200,
	status: "delivered",
};
const SAMPLE_ROWS = 4;

function DeliveriesSkeleton() {
	return (
		<ContentSkeleton label="Loading the deliveries">
			<ul className="divide-y divide-border">
				<Repeat count={SAMPLE_ROWS}>
					{(index) => <DeliveryRow delivery={SAMPLE} key={index} />}
				</Repeat>
			</ul>
		</ContentSkeleton>
	);
}

function DeliveriesBody({ id }: { id: string }) {
	const [rows, setRows] = useState<EventWebhookDeliveryView[] | null>(null);
	const [failed, setFailed] = useState(false);

	const load = useCallback(async () => {
		setFailed(false);
		const next = await loadEventWebhookDeliveries(id);
		setRows(next);
		setFailed(next === null);
	}, [id]);

	useEffect(() => {
		load().catch(() => setFailed(true));
	}, [load]);

	if (failed) {
		return (
			<div className="space-y-3" role="alert">
				<p className="text-foreground/70 text-sm">
					The deliveries could not be loaded right now.
				</p>
				<Button onClick={load} size="sm" type="button" variant="outline">
					Try again
				</Button>
			</div>
		);
	}
	if (!rows) {
		return <DeliveriesSkeleton />;
	}
	if (rows.length === 0) {
		return (
			<p className="text-foreground/70 text-sm">
				Nothing was sent in the last 30 days. Send a test to try your address.
			</p>
		);
	}
	return (
		<ul className="divide-y divide-border">
			{rows.map((delivery) => (
				<DeliveryRow delivery={delivery} key={delivery.id} />
			))}
		</ul>
	);
}

/** The last events sent to one webhook, read again each time it opens. */
export function DeliveriesDialog({
	onOpenChange,
	open,
	webhook,
}: {
	onOpenChange: (open: boolean) => void;
	open: boolean;
	webhook: MyEventWebhook;
}) {
	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaContent className="sm:max-h-[calc(100dvh-2rem)] sm:overflow-y-auto">
				<CredenzaHeader>
					<CredenzaTitle>Recent deliveries</CredenzaTitle>
					<CredenzaDescription className="break-all">
						{webhook.url}
					</CredenzaDescription>
				</CredenzaHeader>
				<DeliveriesBody id={webhook.id} />
			</CredenzaContent>
		</Credenza>
	);
}
