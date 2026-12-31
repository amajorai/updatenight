"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { PageShell } from "@/src/components/page-shell";
import { NoticeSkeleton } from "@/src/components/skeletons/notice-skeleton";
import { isApiAway } from "@/src/lib/deal-owner-form";

const API = process.env.NEXT_PUBLIC_SERVER_URL;

interface Contact {
	email: string | null;
	merchant: string | null;
	optedOut: boolean;
}

type Loaded =
	| { state: "loading" }
	| { state: "invalid" }
	| { state: "unavailable" }
	| { contact: Contact; state: "ready" };

function Notice({
	children,
	text,
	title,
}: {
	children?: ReactNode;
	text: ReactNode;
	title: string;
}) {
	return (
		<PageShell className="max-w-lg" width="narrow">
			<Card>
				<CardHeader>
					<CardTitle>
						<h1 className="[font-family:inherit] [letter-spacing:inherit]">
							{title}
						</h1>
					</CardTitle>
					<CardDescription>{text}</CardDescription>
				</CardHeader>
				{children && <CardContent>{children}</CardContent>}
			</Card>
		</PageShell>
	);
}

/** Who the page is about: "acme.com (d***@acme.com)", or what is known. */
function who(contact: Contact): string {
	if (contact.merchant && contact.email) {
		return `${contact.merchant} (${contact.email})`;
	}
	return contact.merchant ?? contact.email ?? "this address";
}

export function UnsubscribeForm() {
	const token = useSearchParams().get("token") ?? "";
	const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
	const [working, setWorking] = useState(false);
	const [done, setDone] = useState(false);
	const [error, setError] = useState<string | null>(null);

	// Opening the page changes nothing: mail scanners open links too. Only
	// the button below unsubscribes.
	useEffect(() => {
		if (!token) {
			return;
		}
		let stale = false;
		fetch(`${API}/api/deals/unsubscribe?token=${encodeURIComponent(token)}`, {
			credentials: "omit",
			referrerPolicy: "no-referrer",
			cache: "no-store",
		})
			.then(async (response) => {
				if (stale) {
					return;
				}
				if (isApiAway(response.status)) {
					setLoaded({ state: "unavailable" });
					return;
				}
				if (!response.ok) {
					setLoaded({ state: "invalid" });
					return;
				}
				const data = (await response.json()) as Partial<Contact>;
				setLoaded({
					state: "ready",
					contact: {
						optedOut: data.optedOut === true,
						merchant: typeof data.merchant === "string" ? data.merchant : null,
						email: typeof data.email === "string" ? data.email : null,
					},
				});
			})
			.catch(() => {
				if (!stale) {
					setLoaded({ state: "unavailable" });
				}
			});
		return () => {
			stale = true;
		};
	}, [token]);

	async function unsubscribe() {
		setWorking(true);
		setError(null);
		try {
			const response = await fetch(`${API}/api/deals/unsubscribe`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ token }),
				credentials: "omit",
				referrerPolicy: "no-referrer",
				cache: "no-store",
			});
			if (response.ok) {
				setDone(true);
				return;
			}
			setError("That did not work. Please try again.");
		} catch {
			setError("That did not work. Please try again.");
		} finally {
			setWorking(false);
		}
	}

	if (!token || loaded.state === "invalid") {
		return (
			<Notice
				text="Open the unsubscribe link from the email again. If it still does not work, reply to the email and we will remove the address by hand."
				title="This unsubscribe link is not valid"
			/>
		);
	}
	if (loaded.state === "loading") {
		return <NoticeSkeleton label="Checking the link" />;
	}
	if (loaded.state === "unavailable") {
		return (
			<Notice
				text="Please try again in a few minutes, or reply to the email and we will remove the address by hand."
				title="Unsubscribing is not available right now"
			/>
		);
	}
	const { contact } = loaded;
	if (done || contact.optedOut) {
		return (
			<Notice
				text={`Update Night will not send deal invites to ${who(contact)} again. This took effect at once.`}
				title="You are unsubscribed"
			/>
		);
	}
	return (
		<Notice
			text={`Stop all deal invites from Update Night to ${who(contact)}. This takes effect at once and does not expire.`}
			title="Unsubscribe from deal invites"
		>
			<div className="space-y-3">
				<Button
					className="w-full"
					disabled={working}
					onClick={unsubscribe}
					type="button"
				>
					{working ? "Unsubscribing" : "Unsubscribe"}
				</Button>
				{error && (
					<p className="text-destructive text-sm" role="alert">
						{error}
					</p>
				)}
			</div>
		</Notice>
	);
}
