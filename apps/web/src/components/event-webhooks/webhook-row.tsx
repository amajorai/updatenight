"use client";

import {
	EVENT_WEBHOOK_LABELS,
	type MyEventWebhook,
} from "@updatenight/types/event-webhooks";
import { useState } from "react";
import { toast } from "sonner";
import { PANEL_ACTION } from "@/src/components/gallery/gallery-classes";
import {
	deleteEventWebhook,
	deliveryAnswer,
	EVENT_WEBHOOK_FAILED,
	testEventWebhook,
} from "@/src/lib/event-webhooks";
import { DeliveriesDialog } from "./deliveries-dialog";

/** One webhook: its address, what it gets, and what the member can do with it. */
export function WebhookRow({
	confirmRemove,
	onChanged,
	onRemoved,
	webhook,
}: {
	/** Asks the member first; false keeps the webhook. */
	confirmRemove: (webhook: MyEventWebhook) => Promise<boolean>;
	onChanged: (webhook: MyEventWebhook) => void;
	onRemoved: (id: string) => void;
	webhook: MyEventWebhook;
}) {
	const [busy, setBusy] = useState<"remove" | "test" | null>(null);
	const [showing, setShowing] = useState(false);

	async function sendTest() {
		setBusy("test");
		const delivery = await testEventWebhook(webhook.id);
		setBusy(null);
		if (!delivery) {
			toast.error(EVENT_WEBHOOK_FAILED);
			return;
		}
		if (delivery.status !== "delivered") {
			toast.error("The test did not arrive", {
				description: deliveryAnswer(delivery),
			});
			return;
		}
		toast.success("The test arrived");
		if (!webhook.active) {
			// A test that arrives turns the webhook on again on the server.
			onChanged({ ...webhook, active: true });
		}
	}

	async function remove() {
		if (!(await confirmRemove(webhook))) {
			return;
		}
		setBusy("remove");
		const removed = await deleteEventWebhook(webhook.id);
		setBusy(null);
		if (removed) {
			onRemoved(webhook.id);
		} else {
			toast.error(EVENT_WEBHOOK_FAILED);
		}
	}

	return (
		<li className="py-5 first:pt-0 last:pb-0">
			<p className="break-all font-medium text-[14px] text-foreground">
				{webhook.url}
			</p>
			<p className="mt-0.5 text-[13.5px] text-muted-foreground">
				{webhook.events.map((event) => EVENT_WEBHOOK_LABELS[event]).join(" · ")}
			</p>
			{!webhook.active && (
				<p className="mt-2 text-[13.5px] text-destructive">
					Turned off after too many failed deliveries. Send a test that arrives
					to turn it on again.
				</p>
			)}
			<div className="mt-3 flex flex-wrap gap-2">
				<button
					className={PANEL_ACTION}
					disabled={busy !== null}
					onClick={sendTest}
					type="button"
				>
					{busy === "test" ? "Sending" : "Send test"}
				</button>
				<button
					className={PANEL_ACTION}
					onClick={() => setShowing(true)}
					type="button"
				>
					Deliveries
				</button>
				<button
					className={PANEL_ACTION}
					disabled={busy !== null}
					onClick={remove}
					type="button"
				>
					{busy === "remove" ? "Removing" : "Remove"}
				</button>
			</div>
			<DeliveriesDialog
				onOpenChange={setShowing}
				open={showing}
				webhook={webhook}
			/>
		</li>
	);
}
