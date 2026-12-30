"use client";

import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { type FormEvent, useEffect, useState } from "react";
import { PANEL_FIELD } from "@/src/components/gallery/gallery-classes";
import { startMastodonLink } from "@/src/lib/social-links";

/** Sends the member to their own Mastodon server, to allow the link there. */
export function MastodonForm() {
	const [server, setServer] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	// Back from the server can bring this page as it was left, still busy.
	useEffect(() => {
		const shown = (event: PageTransitionEvent) => {
			if (event.persisted) {
				setBusy(false);
			}
		};
		window.addEventListener("pageshow", shown);
		return () => window.removeEventListener("pageshow", shown);
	}, []);

	async function submit(event: FormEvent) {
		event.preventDefault();
		setBusy(true);
		setError(null);
		const result = await startMastodonLink(server.trim());
		if ("error" in result) {
			setBusy(false);
			setError(result.error);
			return;
		}
		// Stays busy: the browser is on its way to the server.
		window.location.assign(result.value);
	}

	return (
		<form className="py-5 first:pt-0 last:pb-0" onSubmit={submit}>
			<h3 className="font-medium text-[14.5px] text-foreground">Mastodon</h3>
			<p className="mt-0.5 text-[13.5px] text-foreground/60 leading-relaxed">
				Enter the server your account is on. You sign in there and allow Update
				Night to post for you.
			</p>
			<div className="mt-3 flex flex-wrap items-center gap-2">
				<Input
					aria-label="Mastodon server"
					autoCapitalize="none"
					autoComplete="off"
					className={`${PANEL_FIELD} min-w-48 flex-1`}
					disabled={busy}
					inputMode="url"
					maxLength={320}
					onChange={(event) => setServer(event.target.value)}
					placeholder="mastodon.social"
					required
					spellCheck={false}
					value={server}
				/>
				<Button disabled={busy || !server.trim()} size="sm" type="submit">
					{busy ? "Opening" : "Link Mastodon"}
				</Button>
			</div>
			{error && (
				<p className="mt-2 text-destructive text-sm" role="alert">
					{error}
				</p>
			)}
		</form>
	);
}
