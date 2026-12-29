"use client";

import type {
	CreatedEventWebhook,
	MyEventWebhook,
	MyEventWebhooks,
} from "@updatenight/types/event-webhooks";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	PANEL,
	PANEL_ACTION,
	PANEL_ACTION_SOLID,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import {
	EVENT_WEBHOOK_FAILED,
	loadMyEventWebhooks,
} from "@/src/lib/event-webhooks";
import { createLiveState, useLiveState } from "@/src/lib/live-state";
import { AddWebhookDialog } from "./add-webhook-dialog";
import { WebhookRow } from "./webhook-row";
import { WebhookSecret } from "./webhook-secret";

/** The viewer's own webhooks after a change in this tab, under "me". */
const myEventWebhooks = createLiveState<MyEventWebhooks>();

/** The newest list, also when a slow answer arrives after another change. */
function change(
	shown: MyEventWebhooks,
	next: (webhooks: MyEventWebhook[]) => MyEventWebhook[]
) {
	const current = myEventWebhooks.get("me") ?? shown;
	myEventWebhooks.set("me", { ...current, webhooks: next(current.webhooks) });
}

function WebhookList({ data }: { data: MyEventWebhooks }) {
	const { confirm, dialog } = useConfirm();
	const [adding, setAdding] = useState(false);
	const [opened, setOpened] = useState(0);
	const [secret, setSecret] = useState<string | null>(null);
	const full = data.webhooks.length >= data.limit;

	function onCreated(created: CreatedEventWebhook) {
		setAdding(false);
		setSecret(created.secret);
		change(data, (webhooks) => [...webhooks, created.webhook]);
	}

	return (
		<>
			{secret && (
				<WebhookSecret onSaved={() => setSecret(null)} secret={secret} />
			)}
			{data.webhooks.length > 0 && (
				<ul className="mb-5 divide-y divide-border">
					{data.webhooks.map((webhook) => (
						<WebhookRow
							confirmRemove={({ url }) =>
								confirm({
									actionLabel: "Remove",
									description: `Nothing is sent to ${url} any more.`,
									destructive: true,
									title: "Remove this webhook?",
								})
							}
							key={webhook.id}
							onChanged={(next) =>
								change(data, (webhooks) =>
									webhooks.map((one) => (one.id === next.id ? next : one))
								)
							}
							onRemoved={(id) =>
								change(data, (webhooks) =>
									webhooks.filter((one) => one.id !== id)
								)
							}
							webhook={webhook}
						/>
					))}
				</ul>
			)}
			{full ? (
				<p className="text-[13.5px] text-muted-foreground">
					You have {data.limit} webhooks, the most you can have. Remove one to
					add another.
				</p>
			) : (
				<button
					className={PANEL_ACTION_SOLID}
					onClick={() => {
						setOpened((count) => count + 1);
						setAdding(true);
					}}
					type="button"
				>
					Add webhook
				</button>
			)}
			<AddWebhookDialog
				key={opened}
				onCreated={onCreated}
				onOpenChange={setAdding}
				open={adding}
			/>
			{dialog}
		</>
	);
}

/**
 * The "Webhooks" section of the account page: addresses that get a signed
 * request when a story or a tool is published. The page leaves it out while
 * the server has webhooks off. The first answer comes from the server render;
 * null means it could not be read there, so this browser asks once more
 * before it shows anything.
 */
export function EventWebhookSettings({
	initial,
}: {
	initial: MyEventWebhooks | null;
}) {
	const [loaded, setLoaded] = useState(initial);
	// A change made in this tab wins over the page Back replays from before it.
	const data = useLiveState(myEventWebhooks, "me") ?? loaded;
	const [checking, setChecking] = useState(initial === null);
	const [off, setOff] = useState(false);
	const [retrying, setRetrying] = useState(false);

	useEffect(() => {
		if (initial) {
			return;
		}
		let current = true;
		loadMyEventWebhooks().then((next) => {
			if (!current) {
				return;
			}
			setChecking(false);
			if (next === "off") {
				setOff(true);
			} else if (next) {
				setLoaded(next);
			}
		});
		return () => {
			current = false;
		};
	}, [initial]);

	async function retry() {
		setRetrying(true);
		const next = await loadMyEventWebhooks();
		setRetrying(false);
		if (next === "off") {
			setOff(true);
		} else if (next) {
			setLoaded(next);
		} else {
			toast.error(EVENT_WEBHOOK_FAILED);
		}
	}

	if (!data && (checking || off)) {
		return null;
	}

	return (
		<section aria-labelledby="account-webhooks" className={PANEL}>
			<h2 className={`${SECTION_TITLE} mb-1`} id="account-webhooks">
				Webhooks
			</h2>
			<p className="mb-5 text-muted-foreground text-xs">
				Get a signed request at your own address when something is published.{" "}
				<Link
					className="underline underline-offset-3 hover:text-foreground"
					href="/docs/api/event-webhooks"
				>
					How it works
				</Link>
			</p>
			{data ? (
				<WebhookList data={data} />
			) : (
				<div className="space-y-3">
					<p className="text-foreground/70 text-sm" role="alert">
						Your webhooks could not be loaded right now.
					</p>
					<button
						className={PANEL_ACTION}
						disabled={retrying}
						onClick={retry}
						type="button"
					>
						{retrying ? "Loading" : "Try again"}
					</button>
				</div>
			)}
		</section>
	);
}
