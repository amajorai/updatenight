"use client";

import { Switch } from "@updatenight/ui/components/switch";
import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import {
	PANEL,
	PANEL_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { apiBase } from "@/src/lib/api-base";
import {
	CLI_INSTALL_COMMAND,
	type MyUsage,
	type UsageSettings,
} from "@/src/lib/usage";

const ROW = "flex items-start justify-between gap-6 py-3";
const NOTE = "mt-0.5 text-[13.5px] text-muted-foreground";

function SettingRow({
	checked,
	children,
	disabled,
	label,
	onChange,
}: {
	checked: boolean;
	children: ReactNode;
	disabled: boolean;
	label: string;
	onChange: (checked: boolean) => void;
}) {
	const id = useId();
	return (
		<div className={ROW}>
			<div className="min-w-0">
				<label className="font-medium text-[14px] text-foreground" htmlFor={id}>
					{label}
				</label>
				<p className={NOTE}>{children}</p>
			</div>
			<Switch
				checked={checked}
				className="mt-0.5"
				disabled={disabled}
				id={id}
				onCheckedChange={onChange}
			/>
		</div>
	);
}

function SyncCommand({
	className = "mt-3",
	command,
}: {
	className?: string;
	command: string;
}) {
	const [copied, setCopied] = useState(false);
	return (
		<div
			className={`${className} flex items-center gap-2 rounded-xl bg-background py-1.5 pr-1.5 pl-4`}
		>
			<code className="min-w-0 flex-1 truncate font-mono text-[13.5px] text-foreground">
				{command}
			</code>
			<button
				aria-label={copied ? "Copied" : "Copy the command"}
				className={PANEL_ACTION}
				onClick={async () => {
					try {
						await navigator.clipboard.writeText(command);
						setCopied(true);
						setTimeout(() => setCopied(false), 1500);
					} catch {
						toast.error("Could not copy. Select the command instead.");
					}
				}}
				type="button"
			>
				{copied ? (
					<Check aria-hidden="true" className="size-4" />
				) : (
					<Copy aria-hidden="true" className="size-4" />
				)}
			</button>
		</div>
	);
}

/**
 * The account's token usage section: whether synced usage shows on the
 * public profile, and whether the person is on the leaderboard. Both start
 * off. Turning sharing off deletes the synced days on the server.
 */
export function TokenUsageSettings({ initial }: { initial: MyUsage }) {
	const router = useRouter();
	const [settings, setSettings] = useState<UsageSettings>(initial.settings);
	const [saving, setSaving] = useState(false);
	const hasProfile = initial.profile !== null;

	async function save(change: Partial<UsageSettings>) {
		setSaving(true);
		try {
			const res = await fetch(`${apiBase()}/api/usage/settings`, {
				body: JSON.stringify(change),
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				method: "PATCH",
			});
			const body = (await res.json().catch(() => ({}))) as Partial<
				UsageSettings & { message: string }
			>;
			if (!res.ok) {
				toast.error("Could not save", {
					description: body.message ?? "Please try again.",
				});
				return;
			}
			setSettings({
				usageOnLeaderboard: Boolean(body.usageOnLeaderboard),
				usageSharing: Boolean(body.usageSharing),
			});
			router.refresh();
		} catch {
			toast.error("Could not save", { description: "Network error" });
		} finally {
			setSaving(false);
		}
	}

	return (
		<section
			aria-labelledby="token-usage-title"
			className={`${PANEL} scroll-mt-6`}
			id="token-usage"
		>
			<h2 className={`${SECTION_TITLE} mb-1`} id="token-usage-title">
				Token usage
			</h2>
			<p className="text-[14px] text-muted-foreground">
				Show how much you build with Claude Code, Codex and Gemini CLI. Only day
				totals are sent: tokens, cost, model and project folder name, with a
				random id for each computer so they add up.
			</p>

			{hasProfile ? (
				<div className="mt-3 divide-y divide-border">
					<SettingRow
						checked={settings.usageSharing}
						disabled={saving}
						label="Share on my profile"
						onChange={(checked) => save({ usageSharing: checked })}
					>
						{settings.usageSharing
							? "Turning this off deletes your synced usage."
							: "Off. Nothing is synced or shown."}
					</SettingRow>
					<SettingRow
						checked={settings.usageOnLeaderboard}
						disabled={saving || !settings.usageSharing}
						label="Show me on the leaderboard"
						onChange={(checked) => save({ usageOnLeaderboard: checked })}
					>
						Rank by tokens and spend next to other builders.
					</SettingRow>
				</div>
			) : (
				<p className="mt-4 text-[14px] text-foreground">
					<Link className="underline underline-offset-4" href="/portfolio">
						Set up your public profile
					</Link>{" "}
					first.
				</p>
			)}

			{hasProfile && settings.usageSharing && (
				<div className="mt-2">
					<p className="text-[14px] text-foreground">
						Sync from a terminal. The first time, install the{" "}
						<Link
							className="underline underline-offset-4"
							href="/docs/cli/installation"
						>
							CLI
						</Link>{" "}
						and sign in:
					</p>
					<SyncCommand command={CLI_INSTALL_COMMAND} />
					<SyncCommand className="mt-2" command="un login" />
					<SyncCommand className="mt-2" command={initial.command} />
					{initial.profile?.isPublic === false && (
						<p className={NOTE}>
							Your profile is private, so nobody else sees your usage.{" "}
							<Link className="underline underline-offset-4" href="/portfolio">
								Make it public
							</Link>
						</p>
					)}
				</div>
			)}
		</section>
	);
}
