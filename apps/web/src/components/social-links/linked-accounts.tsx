"use client";

import {
	type LinkedSocialAccount,
	type MySocialLinks,
	SOCIAL_LINK_PLATFORM_LABELS,
} from "@updatenight/types/social-links";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { useState } from "react";
import { toast } from "sonner";
import { unlinkSocialAccount } from "@/src/lib/social-links";

/** What is left to do on the network itself after an unlink. */
function afterUnlink(account: LinkedSocialAccount, revoked: boolean): string {
	if (account.platform === "bluesky") {
		return "Unlinked. Delete the app password in your Bluesky settings too.";
	}
	return revoked
		? "Unlinked"
		: "Unlinked here. Your server did not confirm it, so remove Update Night in its settings under Authorized apps.";
}

/** The accounts a member linked, each with Unlink. */
export function LinkedAccounts({
	accounts,
	onSaved,
}: {
	accounts: LinkedSocialAccount[];
	onSaved: (next: MySocialLinks) => void;
}) {
	const { confirm, dialog } = useConfirm();
	const [busyId, setBusyId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	async function unlink(account: LinkedSocialAccount) {
		const sure = await confirm({
			actionLabel: "Unlink",
			description:
				"New posts no longer go there, and copies that still wait are not sent. What is there already stays.",
			destructive: true,
			title: `Unlink ${account.handle}?`,
		});
		if (!sure) {
			return;
		}
		setBusyId(account.id);
		setError(null);
		const result = await unlinkSocialAccount(account.id);
		setBusyId(null);
		if ("error" in result) {
			setError(result.error);
			return;
		}
		onSaved(result.value.links);
		toast.success(afterUnlink(account, result.value.revoked));
	}

	return (
		<div className="py-5 first:pt-0 last:pb-0">
			<ul className="space-y-3">
				{accounts.map((account) => (
					<li
						className="flex items-center justify-between gap-3"
						key={account.id}
					>
						<div className="min-w-0">
							<a
								className="block truncate font-medium text-[14.5px] text-foreground underline-offset-2 hover:underline"
								href={account.profileUrl}
								rel="noopener noreferrer"
								target="_blank"
							>
								{account.handle}
							</a>
							<p className="mt-0.5 text-[13.5px] text-foreground/55 leading-relaxed">
								{SOCIAL_LINK_PLATFORM_LABELS[account.platform]}
								{account.needsRelink &&
									". The sign-in no longer works. Link it again below."}
							</p>
						</div>
						<Button
							aria-label={`Unlink ${account.handle}`}
							disabled={busyId !== null}
							onClick={() => unlink(account)}
							size="sm"
							type="button"
							variant="outline"
						>
							{busyId === account.id ? "Unlinking" : "Unlink"}
						</Button>
					</li>
				))}
			</ul>
			{error && (
				<p className="mt-2 text-destructive text-sm" role="alert">
					{error}
				</p>
			)}
			{dialog}
		</div>
	);
}
