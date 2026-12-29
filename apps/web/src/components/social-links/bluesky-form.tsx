"use client";

import type { MySocialLinks } from "@updatenight/types/social-links";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { PANEL_FIELD } from "@/src/components/gallery/gallery-classes";
import { linkBluesky } from "@/src/lib/social-links";

/** Links a Bluesky account with its handle and an app password. */
export function BlueskyForm({
	onSaved,
}: {
	onSaved: (next: MySocialLinks) => void;
}) {
	const [handle, setHandle] = useState("");
	const [appPassword, setAppPassword] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function submit(event: FormEvent) {
		event.preventDefault();
		setBusy(true);
		setError(null);
		const result = await linkBluesky(handle.trim(), appPassword.trim());
		setBusy(false);
		if ("error" in result) {
			setError(result.error);
			return;
		}
		setHandle("");
		setAppPassword("");
		onSaved(result.value);
		toast.success("Bluesky account linked");
	}

	return (
		<form className="py-5 first:pt-0 last:pb-0" onSubmit={submit}>
			<h3 className="font-medium text-[14.5px] text-foreground">Bluesky</h3>
			<p
				className="mt-0.5 text-[13.5px] text-foreground/55 leading-relaxed"
				id="bluesky-help"
			>
				Use an app password, never your main password. Make one in{" "}
				<a
					className="text-foreground underline underline-offset-2 hover:no-underline"
					href="https://bsky.app/settings/app-passwords"
					rel="noopener noreferrer"
					target="_blank"
				>
					Bluesky settings
				</a>
				. It looks like xxxx-xxxx-xxxx-xxxx, and you can delete it there at any
				time.
			</p>
			<div className="mt-3 flex flex-wrap items-center gap-2">
				<Input
					aria-label="Bluesky handle"
					autoCapitalize="none"
					autoComplete="off"
					className={`${PANEL_FIELD} min-w-48 flex-1`}
					disabled={busy}
					maxLength={253}
					onChange={(event) => setHandle(event.target.value)}
					placeholder="name.bsky.social"
					required
					spellCheck={false}
					value={handle}
				/>
				<Input
					aria-describedby="bluesky-help"
					aria-label="Bluesky app password"
					autoComplete="off"
					className={`${PANEL_FIELD} min-w-48 flex-1`}
					disabled={busy}
					maxLength={200}
					onChange={(event) => setAppPassword(event.target.value)}
					placeholder="App password"
					required
					type="password"
					value={appPassword}
				/>
				<Button
					disabled={busy || !(handle.trim() && appPassword.trim())}
					size="sm"
					type="submit"
				>
					{busy ? "Linking" : "Link Bluesky"}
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
