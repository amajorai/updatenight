"use client";

import type {
	AlertType,
	MyAlerts,
	MyTelegramAlerts,
	TelegramLinkStart,
} from "@updatenight/types/alerts";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { useEffect, useState } from "react";
import {
	getMyAlerts,
	saveAlertTypes,
	startTelegramLink,
	unlinkTelegram,
} from "@/src/lib/alerts";
import { AlertTypeSwitches } from "./alert-type-switches";

/** How often the page asks whether the chat got linked. */
const LINK_CHECK_MS = 3000;

/**
 * Telegram alerts: link a chat with a one-time start link, unlink it, and
 * pick the kinds it gets. After "Link Telegram" the page waits for the
 * member to press Start in the bot, then shows the chat as linked.
 */
export function TelegramAlerts({
	data,
	onSaved,
	types,
}: {
	data: MyTelegramAlerts;
	onSaved: (next: MyAlerts) => void;
	types: AlertType[];
}) {
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const [link, setLink] = useState<TelegramLinkStart | null>(null);
	const pending = link !== null && !data.linked;

	useEffect(() => {
		if (!link || data.linked) {
			return;
		}
		const until = Date.parse(link.expiresAt);
		const timer = window.setInterval(async () => {
			if (Date.now() > until) {
				window.clearInterval(timer);
				setLink(null);
				return;
			}
			const next = await getMyAlerts();
			if (next?.telegram?.linked) {
				window.clearInterval(timer);
				setLink(null);
				onSaved(next);
			}
		}, LINK_CHECK_MS);
		return () => window.clearInterval(timer);
	}, [link, data.linked, onSaved]);

	async function run(work: () => Promise<MyAlerts | null>) {
		setBusy(true);
		const next = await work();
		setBusy(false);
		setFailed(next === null);
		if (next) {
			onSaved(next);
		}
	}

	async function startLink() {
		setBusy(true);
		const started = await startTelegramLink();
		setBusy(false);
		setFailed(started === null);
		setLink(started);
	}

	return (
		<div className="py-5 first:pt-0 last:pb-0">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="min-w-0">
					<h3 className="font-medium text-[14.5px] text-foreground">
						Telegram
					</h3>
					<p className="mt-0.5 text-[13.5px] text-foreground/55 leading-relaxed">
						{data.linked
							? `Alerts go to ${data.linkedName ?? "your chat"} from @${data.bot}.`
							: `Get alerts in a chat with @${data.bot}.`}
					</p>
				</div>
				{data.linked ? (
					<Button
						disabled={busy}
						onClick={() => run(unlinkTelegram)}
						size="sm"
						type="button"
						variant="outline"
					>
						Unlink
					</Button>
				) : (
					!pending && (
						<Button disabled={busy} onClick={startLink} size="sm" type="button">
							{busy ? "Starting" : "Link Telegram"}
						</Button>
					)
				)}
			</div>
			{pending && link && (
				<div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-background p-4">
					<p className="min-w-0 flex-1 text-[13.5px] text-foreground/70">
						Open Telegram and press Start. This page updates once the chat is
						linked.
					</p>
					<a
						className={buttonVariants({ size: "sm" })}
						href={link.url}
						rel="noopener noreferrer"
						target="_blank"
					>
						Open Telegram
					</a>
				</div>
			)}
			{data.linked && (
				<AlertTypeSwitches
					disabled={busy}
					onChange={(type, on) =>
						run(() => saveAlertTypes("telegram", { [type]: on }))
					}
					types={types}
					value={data.types}
				/>
			)}
			{failed && (
				<p className="mt-2 text-destructive text-sm" role="alert">
					That did not work. Please try again.
				</p>
			)}
		</div>
	);
}
