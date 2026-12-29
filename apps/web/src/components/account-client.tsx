"use client";

import { FREE_LIMITS_SUMMARY } from "@updatenight/config/pricing-tiers";
import { Input } from "@updatenight/ui/components/input";
import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { useRouter } from "next/navigation";
import { type ReactNode, Suspense, useRef, useState } from "react";
import { toast } from "sonner";
import { AuthErrorNotice } from "@/src/components/auth-error-notice";
import {
	PANEL,
	PANEL_ACTION,
	PANEL_ACTION_SOLID,
	PANEL_FIELD,
	PANEL_HEADLINE,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { PlanAction } from "@/src/components/plan-action";
import { SignInMethods } from "@/src/components/sign-in-methods";
import { TimeZoneSettings } from "@/src/components/time-zone-settings";
import { TokenUsageSettings } from "@/src/components/usage/token-usage-settings";
import { apiBase } from "@/src/lib/api-base";
import { updateProfileAction } from "@/src/lib/profile-actions";
import type { MyUsage } from "@/src/lib/usage";

/** The small label over a field of the profile form. */
const FIELD_LABEL = "mb-1.5 block text-[13px] text-muted-foreground";

interface UserData {
	email: string;
	image?: string | null;
	name?: string;
	tier: string;
	username?: string;
}

export interface UsageData {
	chatCostWeight: number;
	chatWindowHours: number;
	chatWindowLimit: number;
	chatWindowResetAt: string | null;
	chatWindowUsed: number;
	searchCostWeight: number;
	searchWindowHours: number;
	searchWindowLimit: number;
	searchWindowResetAt: string | null;
	searchWindowUsed: number;
}

function usagePercent(
	searchUsed: number,
	searchLimit: number,
	chatUsed: number,
	chatLimit: number,
	searchWeight: number,
	chatWeight: number
): number {
	const totalUsed = searchUsed * searchWeight + chatUsed * chatWeight;
	const totalLimit = searchLimit * searchWeight + chatLimit * chatWeight;
	if (totalLimit === 0) {
		return 0;
	}
	return Math.min(100, Math.round((totalUsed / totalLimit) * 100));
}

function usageLabel(pct: number): string {
	if (pct === 0) {
		return "No usage";
	}
	if (pct < 30) {
		return "Light usage";
	}
	if (pct < 60) {
		return "Moderate usage";
	}
	if (pct < 90) {
		return "Heavy usage";
	}
	return "Near limit";
}

function formatResetIn(resetAt: string | null, windowHours: number): string {
	if (!resetAt) {
		return `Resets after ${windowHours}h of first use`;
	}
	const ms = new Date(resetAt).getTime() - Date.now();
	if (ms <= 0) {
		return "Resetting…";
	}
	const h = Math.floor(ms / 3_600_000);
	const m = Math.floor((ms % 3_600_000) / 60_000);
	if (h > 0) {
		return `Resets in ${h}h ${m}m`;
	}
	return `Resets in ${m}m`;
}

async function parseErrorMessage(
	res: Response,
	fallback: string
): Promise<string> {
	try {
		const body = (await res.json()) as { error?: string };
		return body.error ?? fallback;
	} catch {
		return fallback;
	}
}

function getUsageBarClass(pct: number): string {
	if (pct >= 90) {
		return "bg-destructive";
	}
	if (pct >= 60) {
		return "bg-muted-foreground";
	}
	return "bg-foreground";
}

export function AccountClient({
	alerts = null,
	messages = null,
	discordGroup = null,
	eventWebhooks = null,
	newsletter = null,
	socials = null,
	tokenUsage = null,
	twoStep = null,
	user,
	usage,
}: {
	/** The Alerts panel; null while the server has alerts off. */
	alerts?: ReactNode;
	/** The Messages panel; null while direct messages are off. */
	messages?: ReactNode;
	/** The Discord group of Pro; null while the server has it off. */
	discordGroup?: ReactNode;
	/** The Webhooks panel; null while the server has event webhooks off. */
	eventWebhooks?: ReactNode;
	/** The Email panel; null while the newsletter is not public. */
	newsletter?: ReactNode;
	/** The Linked accounts panel; null while the server has it off. */
	socials?: ReactNode;
	/** Token usage sharing; null when the API could not say. */
	tokenUsage?: MyUsage | null;
	/** The Two-step sign-in panel. */
	twoStep?: ReactNode;
	user: UserData;
	usage: UsageData | null;
}) {
	const router = useRouter();
	const [editing, setEditing] = useState(false);
	const [nameValue, setNameValue] = useState(user.name ?? "");
	const [usernameValue, setUsernameValue] = useState(user.username ?? "");
	const [saving, setSaving] = useState(false);
	const [avatarUploading, setAvatarUploading] = useState(false);
	const [localImage, setLocalImage] = useState<string | null | undefined>(
		user.image
	);
	const fileInputRef = useRef<HTMLInputElement>(null);

	async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		if (!file) {
			return;
		}
		setAvatarUploading(true);
		try {
			const formData = new FormData();
			formData.append("avatar", file);
			const res = await fetch(`${apiBase()}/api/profile/avatar`, {
				method: "POST",
				credentials: "include",
				body: formData,
			});
			if (!res.ok) {
				const msg = await parseErrorMessage(res, "Upload failed");
				toast.error("Upload failed", { description: msg });
				return;
			}
			const data = (await res.json()) as { image?: string };
			setLocalImage(data.image ?? null);
			toast.success("Avatar updated");
			router.refresh();
		} catch (err) {
			toast.error("Upload failed", {
				description: err instanceof Error ? err.message : "Network error",
			});
		} finally {
			setAvatarUploading(false);
			if (fileInputRef.current) {
				fileInputRef.current.value = "";
			}
		}
	}

	async function handleAvatarRemove() {
		setAvatarUploading(true);
		try {
			const res = await fetch(`${apiBase()}/api/profile/avatar`, {
				method: "DELETE",
				credentials: "include",
			});
			if (!res.ok) {
				const msg = await parseErrorMessage(res, "Remove failed");
				toast.error("Remove failed", { description: msg });
				return;
			}
			setLocalImage(null);
			toast.success("Avatar removed");
			router.refresh();
		} catch (err) {
			toast.error("Remove failed", {
				description: err instanceof Error ? err.message : "Network error",
			});
		} finally {
			setAvatarUploading(false);
		}
	}

	const pct = usage
		? usagePercent(
				usage.searchWindowUsed,
				usage.searchWindowLimit,
				usage.chatWindowUsed,
				usage.chatWindowLimit,
				usage.searchCostWeight,
				usage.chatCostWeight
			)
		: 0;

	const resetLabel = usage
		? formatResetIn(
				usage.searchWindowResetAt ?? usage.chatWindowResetAt,
				usage.searchWindowHours
			)
		: "";

	const profileForm = (
		<form
			className="min-w-0 flex-1"
			onSubmit={async (e) => {
				e.preventDefault();
				setSaving(true);
				try {
					await updateProfileAction({
						name: nameValue,
						username: usernameValue,
					});
					setEditing(false);
					router.refresh();
					toast.success("Profile updated");
				} catch (err) {
					toast.error("Profile update failed", {
						description:
							err instanceof Error ? err.message : "Please try again.",
					});
				} finally {
					setSaving(false);
				}
			}}
		>
			<div className="grid gap-3 sm:grid-cols-2">
				<div>
					<label className={FIELD_LABEL} htmlFor="account-name">
						Name
					</label>
					<Input
						className={PANEL_FIELD}
						id="account-name"
						onChange={(e) => setNameValue(e.target.value)}
						placeholder="Name"
						type="text"
						value={nameValue}
					/>
				</div>
				<div>
					<label className={FIELD_LABEL} htmlFor="account-username">
						Username
					</label>
					<div className="relative">
						<span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted-foreground text-sm">
							@
						</span>
						<Input
							className={cn(PANEL_FIELD, "pl-8")}
							id="account-username"
							onChange={(e) => setUsernameValue(e.target.value.toLowerCase())}
							placeholder="username"
							type="text"
							value={usernameValue}
						/>
					</div>
				</div>
			</div>
			<div className="mt-4 flex flex-wrap gap-2">
				<button className={PANEL_ACTION_SOLID} disabled={saving} type="submit">
					Save
				</button>
				<button
					className={PANEL_ACTION}
					onClick={() => {
						setNameValue(user.name ?? "");
						setUsernameValue(user.username ?? "");
						setEditing(false);
					}}
					type="button"
				>
					Cancel
				</button>
			</div>
		</form>
	);

	return (
		<PageShell className="space-y-4">
			<PageHeader className="mb-6" title="Account" />

			{/* Why a GitHub or Google sign-in was not connected, if it was not.
			    No margin of its own: the page's space-y-4 spaces it. */}
			<Suspense>
				<AuthErrorNotice className="" />
			</Suspense>

			{/* The page fills the frame: the profile is one band across it, and
			    the two smaller blocks share the row under it at one height. */}
			<section aria-labelledby="account-profile-title" className={PANEL}>
				<h2 className={`${SECTION_TITLE} mb-4`} id="account-profile-title">
					Profile
				</h2>
				<div className="flex flex-wrap items-center gap-x-6 gap-y-5">
					<div
						className={cn(
							"flex min-w-0 flex-1 basis-72 gap-4 sm:gap-6",
							editing ? "flex-col sm:flex-row sm:items-start" : "items-center"
						)}
					>
						<div className="relative size-16 shrink-0 overflow-hidden rounded-full ring-1 ring-black/[0.06] sm:size-24 dark:ring-white/[0.08]">
							{/* biome-ignore lint/performance/noImgElement: external/dynamic avatar URL */}
							{/* biome-ignore lint/correctness/useImageSize: size controlled via className prop */}
							<img
								alt={user.name ?? "Avatar"}
								className="h-full w-full object-cover"
								src={localImage ?? getDiceBearUrl(user.name ?? user.email)}
							/>
							{avatarUploading && (
								<div className="absolute inset-0 flex items-center justify-center bg-black/40">
									<span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
								</div>
							)}
						</div>

						{editing ? (
							profileForm
						) : (
							<div className="min-w-0">
								<p className={`${PANEL_HEADLINE} truncate pb-1`}>
									{user.name ?? "No name set"}
								</p>
								{user.username && (
									<p className="mt-1.5 truncate text-[14px] text-foreground/70">
										@{user.username}
									</p>
								)}
								<p className="mt-0.5 truncate text-[14px] text-muted-foreground">
									{user.email}
								</p>
							</div>
						)}
					</div>

					{!editing && (
						<div className="flex flex-wrap gap-2">
							<button
								className={PANEL_ACTION}
								onClick={() => setEditing(true)}
								type="button"
							>
								Edit profile
							</button>
							<button
								className={PANEL_ACTION}
								disabled={avatarUploading}
								onClick={() => fileInputRef.current?.click()}
								type="button"
							>
								Change photo
							</button>
							{localImage && (
								<button
									className={cn(PANEL_ACTION, "text-destructive")}
									disabled={avatarUploading}
									onClick={handleAvatarRemove}
									type="button"
								>
									Remove photo
								</button>
							)}
						</div>
					)}
				</div>

				<input
					accept="image/jpeg,image/png,image/webp,image/gif"
					className="hidden"
					onChange={handleAvatarChange}
					ref={fileInputRef}
					type="file"
				/>
			</section>

			<div className="grid gap-4 lg:grid-cols-2">
				<div className={PANEL}>
					<SignInMethods email={user.email} />
				</div>

				<section
					aria-labelledby="account-plan-title"
					className={`${PANEL} flex flex-col`}
				>
					<h2 className={`${SECTION_TITLE} mb-4`} id="account-plan-title">
						Plan
					</h2>
					<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
						<div className="min-w-0">
							<p className={`${PANEL_HEADLINE} pb-1 capitalize`}>
								{user.tier === "unavailable" ? "Plan unavailable" : user.tier}
							</p>
							{user.tier === "free" && (
								<p className="mt-1.5 text-[14px] text-muted-foreground">
									{FREE_LIMITS_SUMMARY}
								</p>
							)}
						</div>
						<PlanAction tier={user.tier} />
					</div>

					{usage && (
						<div className="mt-auto space-y-2 pt-8">
							<div className="flex items-center justify-between text-[14px]">
								<p className="font-medium text-foreground">Usage</p>
								<p className="text-muted-foreground">{usageLabel(pct)}</p>
							</div>
							<div className="h-2 w-full overflow-hidden rounded-full bg-background">
								<div
									className={`h-full rounded-full transition-all ${getUsageBarClass(pct)}`}
									style={{ width: `${pct}%` }}
								/>
							</div>
							{/* The time left is worked out on each side, so the minute
							    can differ between the server and the browser. */}
							<p
								className="text-[13px] text-muted-foreground"
								suppressHydrationWarning
							>
								{resetLabel} · searches + AI chats
							</p>
						</div>
					)}
				</section>
			</div>

			{discordGroup}

			{twoStep}

			<TimeZoneSettings />

			{newsletter}

			{socials}

			{alerts}

			{messages}

			{eventWebhooks}

			{tokenUsage && <TokenUsageSettings initial={tokenUsage} />}
		</PageShell>
	);
}
