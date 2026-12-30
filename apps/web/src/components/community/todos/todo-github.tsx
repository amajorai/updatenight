"use client";

import type { TodoGithubState } from "@updatenight/types/todos";
import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Switch } from "@updatenight/ui/components/switch";
import Link from "next/link";
import { useId, useState } from "react";
import {
	PANEL,
	PANEL_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { TimeAgo } from "@/src/components/time-ago";

const items = (count: number) =>
	count === 1 ? "1 item from GitHub" : `${count} items from GitHub`;

function GithubStatus({ state }: { state: TodoGithubState }) {
	if (state.unlinked) {
		return (
			<p>
				This stopped because the GitHub account it used is no longer one of your
				sign-in methods.
			</p>
		);
	}
	if (!state.enabled) {
		return null;
	}
	return (
		<p>
			{state.lastSyncedAt ? (
				<>
					Last checked <TimeAgo value={state.lastSyncedAt} />.
				</>
			) : (
				"The first check runs within the hour."
			)}
		</p>
	);
}

/**
 * The owner's switch for items from GitHub. Switching it off asks what
 * happens to the ones already on the list.
 */
export function TodoGithubPanel({
	onSwitch,
	state,
}: {
	/** True when it was saved. */
	onSwitch: (enabled: boolean, removeImported: boolean) => Promise<boolean>;
	state: TodoGithubState;
}) {
	const id = useId();
	const [saving, setSaving] = useState(false);
	const [asking, setAsking] = useState(false);

	async function change(enabled: boolean, removeImported = false) {
		setSaving(true);
		const saved = await onSwitch(enabled, removeImported);
		setSaving(false);
		if (saved) {
			setAsking(false);
		}
	}

	function toggle(on: boolean) {
		if (!on && state.imported > 0) {
			setAsking(true);
			return;
		}
		change(on);
	}

	return (
		<section aria-labelledby={`${id}-title`} className={PANEL}>
			<div className="flex items-start justify-between gap-4">
				<h3 className={SECTION_TITLE} id={`${id}-title`}>
					Add my closed issues and merged pull requests
				</h3>
				{(state.linked || state.enabled) && (
					<Switch
						aria-labelledby={`${id}-title`}
						checked={state.enabled}
						className="mt-0.5"
						disabled={saving}
						onCheckedChange={toggle}
					/>
				)}
			</div>
			<div className="mt-1.5 max-w-prose space-y-1.5 text-[13.5px] text-foreground/60 leading-relaxed">
				<p>
					While this is on, work you finish in public GitHub repositories shows
					here as done. Private repositories never show.
				</p>
				<GithubStatus state={state} />
			</div>
			<div className="mt-4 flex flex-wrap gap-2 empty:hidden">
				{!(state.linked || state.enabled) && (
					<Link className={PANEL_ACTION} href="/account">
						Add GitHub to your sign-in methods
					</Link>
				)}
				{!state.enabled && state.imported > 0 && (
					<button
						className={PANEL_ACTION}
						disabled={saving}
						onClick={() => setAsking(true)}
						type="button"
					>
						Remove {items(state.imported)}
					</button>
				)}
			</div>
			<Credenza onOpenChange={setAsking} open={asking}>
				<CredenzaContent>
					<CredenzaHeader>
						<CredenzaTitle>
							{state.enabled
								? "Keep the items from GitHub?"
								: "Remove the items from GitHub?"}
						</CredenzaTitle>
						<CredenzaDescription>
							You have {items(state.imported)} on your list.{" "}
							{state.enabled
								? "Nothing new is added after you switch this off."
								: "Removing them does not change anything on GitHub."}
						</CredenzaDescription>
					</CredenzaHeader>
					<CredenzaFooter>
						<Button
							disabled={saving}
							onClick={() => change(false, true)}
							variant={state.enabled ? "outline" : "destructive"}
						>
							{state.enabled ? "Switch off and remove" : "Remove"}
						</Button>
						<Button
							disabled={saving}
							onClick={() => (state.enabled ? change(false) : setAsking(false))}
							variant={state.enabled ? "default" : "outline"}
						>
							{state.enabled ? "Switch off and keep" : "Keep"}
						</Button>
					</CredenzaFooter>
				</CredenzaContent>
			</Credenza>
		</section>
	);
}
