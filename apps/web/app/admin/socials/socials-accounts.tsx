"use client";

import {
	AdminNotice,
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { useState } from "react";
import { toast } from "sonner";
import { guardActions } from "@/src/lib/two-step/confirm";
import { type AccountDraft, AccountForm } from "./account-form";
import {
	type AccountInput,
	removeSocialAccountAction,
	saveSocialAccountAction,
	startSocialLinkAction,
} from "./actions";
import {
	isSocialPlatform,
	PLATFORM_INFO,
	SOCIAL_PLATFORMS,
	type SocialAccount,
	type SocialPlatform,
	type SocialsStatus,
} from "./socials-types";

// The API may ask for a second step before it does these.
const guarded = guardActions({
	removeSocialAccountAction,
	saveSocialAccountAction,
	startSocialLinkAction,
});

/** Lets Treg post to one more account: Treg's own sign-in opens in a tab. */
function LinkOnTreg({ onLinked }: { onLinked: () => Promise<void> }) {
	const [platform, setPlatform] = useState<SocialPlatform>("x");
	const [busy, setBusy] = useState(false);
	const [opened, setOpened] = useState(false);

	const start = async () => {
		setBusy(true);
		try {
			const result = await guarded.startSocialLinkAction(platform);
			if (result.ok) {
				window.open(result.url, "_blank", "noopener,noreferrer");
				setOpened(true);
			} else {
				toast.error(result.error);
			}
		} finally {
			setBusy(false);
		}
	};

	return (
		<AdminPanel className="flex flex-col gap-4">
			<p className="text-foreground/70 text-sm">
				Sign in to the account on Treg first. It opens in a new tab.
			</p>
			<div className="flex flex-wrap items-center gap-2">
				<NativeSelect
					aria-label="Network"
					onChange={(event) => {
						if (isSocialPlatform(event.target.value)) {
							setPlatform(event.target.value);
						}
					}}
					size="sm"
					value={platform}
				>
					{SOCIAL_PLATFORMS.map((item) => (
						<NativeSelectOption key={item} value={item}>
							{PLATFORM_INFO[item].label}
						</NativeSelectOption>
					))}
				</NativeSelect>
				<Button disabled={busy} onClick={start} size="sm">
					{busy ? "Opening" : "Link on Treg"}
				</Button>
				{opened && (
					<Button onClick={onLinked} size="sm" variant="ghost">
						I have linked it
					</Button>
				)}
			</div>
		</AdminPanel>
	);
}

function AccountRow({
	account,
	busy,
	linked,
	onEdit,
	onRemove,
	onToggle,
}: {
	account: SocialAccount;
	busy: boolean;
	linked: string | null;
	onEdit: () => void;
	onRemove: () => void;
	onToggle: () => void;
}) {
	const info = PLATFORM_INFO[account.platform];
	const missing = info.needsTarget && !account.resourceRef;
	return (
		<AdminPanel className="flex flex-col gap-4">
			<div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
				<div className="min-w-0">
					<p className="truncate font-medium text-[17px] text-foreground">
						{account.label}
					</p>
					<p className="truncate text-foreground/60 text-sm">
						{[info.label, account.handle, linked].filter(Boolean).join(" · ")}
					</p>
				</div>
				{account.enabled ? (
					<Badge className="bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
						On
					</Badge>
				) : (
					<Badge className="bg-foreground/10 text-foreground/70">Paused</Badge>
				)}
			</div>
			{missing && (
				<p className="text-amber-800 text-sm dark:text-amber-200">
					Add the {info.targetLabel} before posting here.
				</p>
			)}
			<div className="flex flex-wrap gap-2">
				<Button
					aria-label={`Change ${account.label}`}
					disabled={busy}
					onClick={onEdit}
					size="sm"
					variant="secondary"
				>
					Change
				</Button>
				<Button
					aria-label={`${account.enabled ? "Pause" : "Turn on"} ${account.label}`}
					disabled={busy}
					onClick={onToggle}
					size="sm"
					variant="ghost"
				>
					{account.enabled ? "Pause" : "Turn on"}
				</Button>
				<Button
					aria-label={`Remove ${account.label}`}
					disabled={busy}
					onClick={onRemove}
					size="sm"
					variant="ghost"
				>
					Remove
				</Button>
			</div>
		</AdminPanel>
	);
}

export function SocialAccounts({
	onChanged,
	status,
}: {
	onChanged: () => Promise<void>;
	status: SocialsStatus;
}) {
	const [draft, setDraft] = useState<AccountDraft | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const { confirm, dialog } = useConfirm();
	const used = new Set(status.accounts.map((a) => a.tregConnectionId));
	const unused = status.links.filter(
		(link) => !used.has(link.id) && isSocialPlatform(link.provider)
	);

	const save = async (input: AccountInput, accountId: string | null) => {
		setBusy(accountId ?? "new");
		setError(null);
		try {
			const result = await guarded.saveSocialAccountAction(input, accountId);
			if (result.ok) {
				setDraft(null);
				toast.success("Account saved.");
				await onChanged();
			} else {
				setError(result.error ?? "The account was not saved.");
			}
		} finally {
			setBusy(null);
		}
	};

	const toggle = async (account: SocialAccount) => {
		const { id, ...rest } = account;
		setBusy(id);
		try {
			const result = await guarded.saveSocialAccountAction(
				{ ...rest, enabled: !account.enabled },
				id
			);
			if (result.ok) {
				await onChanged();
			} else {
				toast.error(result.error ?? "The account was not saved.");
			}
		} finally {
			setBusy(null);
		}
	};

	const remove = async (account: SocialAccount) => {
		const confirmed = await confirm({
			title: `Remove ${account.label}?`,
			description:
				"Update Night stops posting there. The link on Treg stays until you remove it on Treg.",
			actionLabel: "Remove account",
			destructive: true,
		});
		if (!confirmed) {
			return;
		}
		setBusy(account.id);
		try {
			const result = await guarded.removeSocialAccountAction(account.id);
			if (result.ok) {
				toast.success("Account removed.");
				await onChanged();
			} else {
				toast.error(result.error ?? "The account was not removed.");
			}
		} finally {
			setBusy(null);
		}
	};

	const linkLabel = (account: SocialAccount): string | null => {
		const link = status.links.find((l) => l.id === account.tregConnectionId);
		return link ? link.resourceName || link.name || null : null;
	};

	return (
		<AdminSection
			action={
				<Button
					onClick={() => {
						setError(null);
						setDraft({ kind: "new", platform: "x", linkId: null });
					}}
					size="sm"
					variant="secondary"
				>
					Add account
				</Button>
			}
			description="Each account has its own name, length limit and closing line."
			title="Accounts"
		>
			{status.linksError && (
				<AdminNotice tone="warning">
					Treg did not list the linked accounts: {status.linksError}
				</AdminNotice>
			)}
			{unused.length > 0 && (
				<AdminPanel className="flex flex-col gap-3">
					<p className="font-medium text-[15px] text-foreground">
						Linked on Treg, not set up here
					</p>
					<ul className="flex flex-col gap-2">
						{unused.map((link) => (
							<li
								className="flex flex-wrap items-center justify-between gap-2"
								key={link.id}
							>
								<span className="min-w-0 truncate text-sm">
									{link.resourceName || link.name || `Link ${link.id}`}
									<span className="ml-2 text-foreground/60">
										{isSocialPlatform(link.provider)
											? PLATFORM_INFO[link.provider].label
											: link.provider}
									</span>
								</span>
								<Button
									onClick={() => {
										if (isSocialPlatform(link.provider)) {
											setError(null);
											setDraft({
												kind: "new",
												platform: link.provider,
												linkId: link.id,
											});
										}
									}}
									size="sm"
									variant="secondary"
								>
									Set up
								</Button>
							</li>
						))}
					</ul>
				</AdminPanel>
			)}
			{status.accounts.length === 0 && (
				<p className="text-foreground/60 text-sm">
					No accounts yet. Link one on Treg, then set it up here.
				</p>
			)}
			{status.accounts.map((account) => (
				<AccountRow
					account={account}
					busy={busy === account.id}
					key={account.id}
					linked={linkLabel(account)}
					onEdit={() => {
						setError(null);
						setDraft({ kind: "edit", account });
					}}
					onRemove={() => remove(account)}
					onToggle={() => toggle(account)}
				/>
			))}
			<LinkOnTreg onLinked={onChanged} />
			<AccountForm
				busy={busy !== null}
				draft={draft}
				error={error}
				links={status.links}
				onClose={() => setDraft(null)}
				onSave={(input) =>
					save(input, draft?.kind === "edit" ? draft.account.id : null)
				}
			/>
			{dialog}
		</AdminSection>
	);
}
