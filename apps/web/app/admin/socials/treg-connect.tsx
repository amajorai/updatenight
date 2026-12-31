"use client";

import {
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { Label } from "@updatenight/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { useState } from "react";
import { toast } from "sonner";
import { guardActions } from "@/src/lib/two-step/confirm";
import { disconnectTregAction, selectTregTeamAction } from "./actions";
import type { SocialsStatus } from "./socials-types";
import { TregSignIn } from "./treg-sign-in";

// The API may ask for a second step before it does these.
const guarded = guardActions({ disconnectTregAction, selectTregTeamAction });

function TregSummary({
	onChanged,
	status,
}: {
	onChanged: () => Promise<void>;
	status: SocialsStatus;
}) {
	const [busy, setBusy] = useState(false);
	const { confirm, dialog } = useConfirm();

	const chooseTeam = async (slug: string) => {
		const team = status.teams.find((item) => item.slug === slug);
		if (!team || slug === status.teamSlug) {
			return;
		}
		setBusy(true);
		try {
			const result = await guarded.selectTregTeamAction(team.slug, team.name);
			if (result.ok) {
				toast.success(`Posting as ${team.name}.`);
				await onChanged();
			} else {
				toast.error(result.error ?? "The team was not changed.");
			}
		} finally {
			setBusy(false);
		}
	};

	const signOut = async () => {
		const confirmed = await confirm({
			title: "Sign out of Treg?",
			description:
				"Posting stops until someone signs in again. The accounts set up here stay.",
			actionLabel: "Sign out",
			destructive: true,
		});
		if (!confirmed) {
			return;
		}
		setBusy(true);
		try {
			const result = await guarded.disconnectTregAction();
			if (result.ok) {
				toast.success("Signed out of Treg.");
				await onChanged();
			} else {
				toast.error(result.error ?? "Treg was not signed out.");
			}
		} finally {
			setBusy(false);
		}
	};

	return (
		<AdminPanel className="flex flex-col gap-5">
			<dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
				<div className="min-w-0">
					<dt className="text-foreground/60">Signed in as</dt>
					<dd className="truncate font-medium text-[16px] text-foreground">
						{status.accountEmail ?? "Treg account"}
					</dd>
				</div>
				<div className="min-w-0">
					<dt className="text-foreground/60">Key</dt>
					<dd className="truncate text-[16px] text-foreground tabular-nums">
						{status.tokenHint ?? "Saved"}
						{status.connectedAt && (
							<span className="ml-2 text-foreground/60 text-sm">
								since <LocalTime format="date" value={status.connectedAt} />
							</span>
						)}
					</dd>
				</div>
				{status.teams.length > 1 ? (
					<div className="flex min-w-0 flex-col gap-2 sm:col-span-2">
						<dt>
							<Label htmlFor="treg-team">Team</Label>
						</dt>
						<dd>
							<NativeSelect
								className="w-full sm:w-80"
								disabled={busy}
								id="treg-team"
								onChange={(event) => chooseTeam(event.target.value)}
								value={status.teamSlug ?? ""}
							>
								{status.teams.map((team) => (
									<NativeSelectOption key={team.slug} value={team.slug}>
										{team.name}
									</NativeSelectOption>
								))}
							</NativeSelect>
						</dd>
					</div>
				) : (
					<div className="min-w-0">
						<dt className="text-foreground/60">Team</dt>
						<dd className="truncate text-[16px] text-foreground">
							{status.teamName ?? status.teamSlug ?? "Personal"}
						</dd>
					</div>
				)}
			</dl>
			{status.tokenSource === "env" ? (
				<p className="text-foreground/60 text-sm">
					Signed in with the Treg key in the server settings.
				</p>
			) : (
				<div className="flex flex-wrap gap-2">
					<Button disabled={busy} onClick={signOut} size="sm" variant="ghost">
						Sign out of Treg
					</Button>
				</div>
			)}
			{dialog}
		</AdminPanel>
	);
}

export function TregConnect({
	onChanged,
	status,
}: {
	onChanged: () => Promise<void>;
	status: SocialsStatus;
}) {
	return (
		<AdminSection
			action={
				<a
					className={buttonVariants({ size: "sm", variant: "ghost" })}
					href={status.baseUrl}
					rel="noopener noreferrer"
					target="_blank"
				>
					Open Treg
				</a>
			}
			description="Treg holds the logins of the social accounts, so Update Night never stores their passwords."
			title="Treg"
		>
			{status.connected ? (
				<TregSummary onChanged={onChanged} status={status} />
			) : (
				<TregSignIn onSignedIn={onChanged} />
			)}
		</AdminSection>
	);
}
