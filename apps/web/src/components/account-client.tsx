"use client";

import { FREE_LIMITS_SUMMARY } from "@updatenight/config/pricing-tiers";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { toast } from "sonner";
import { AuthErrorNotice } from "@/src/components/auth-error-notice";
import {
	PANEL,
	PRIMARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { SignInMethods } from "@/src/components/sign-in-methods";
import { updateProfileAction } from "@/src/lib/profile-actions";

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
	user,
	usage,
}: {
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
			const res = await fetch(
				`${process.env.NEXT_PUBLIC_SERVER_URL}/api/profile/avatar`,
				{
					method: "POST",
					credentials: "include",
					body: formData,
				}
			);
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
			const res = await fetch(
				`${process.env.NEXT_PUBLIC_SERVER_URL}/api/profile/avatar`,
				{
					method: "DELETE",
					credentials: "include",
				}
			);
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

	return (
		<PageShell className="space-y-5" width="narrow">
			<PageHeader
				className="mb-6"
				subtitle="Your profile, sign-in methods, plan and usage."
				title="Account"
			/>

			{/* Why a GitHub or Google sign-in was not connected, if it was not.
			    No margin of its own: the page's space-y-5 spaces it. */}
			<Suspense>
				<AuthErrorNotice className="" />
			</Suspense>

			<div className={PANEL}>
				<h2 className={`${SECTION_TITLE} mb-4`}>Profile</h2>
				<div className="flex items-start gap-4">
					<div className="relative shrink-0">
						<div className="relative h-14 w-14 overflow-hidden rounded-full ring-1 ring-black/[0.06] dark:ring-white/[0.08]">
							{/* biome-ignore lint/performance/noImgElement: external/dynamic avatar URL */}
							{/* biome-ignore lint/correctness/useImageSize: size controlled via className prop */}
							<img
								alt={user.name ?? "Avatar"}
								className="h-full w-full object-cover"
								src={localImage ?? getDiceBearUrl(user.name ?? user.email)}
							/>
							{avatarUploading && (
								<div className="absolute inset-0 flex items-center justify-center bg-black/40">
									<span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
								</div>
							)}
						</div>
						<div className="mt-2 flex gap-1">
							<Button
								disabled={avatarUploading}
								onClick={() => fileInputRef.current?.click()}
								size="xs"
								type="button"
								variant="ghost"
							>
								Change
							</Button>
							{localImage && (
								<Button
									className="text-destructive hover:text-destructive"
									disabled={avatarUploading}
									onClick={handleAvatarRemove}
									size="xs"
									type="button"
									variant="ghost"
								>
									Remove
								</Button>
							)}
						</div>
					</div>

					<div className="flex-1">
						{editing ? (
							<form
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
												err instanceof Error
													? err.message
													: "Please try again.",
										});
									} finally {
										setSaving(false);
									}
								}}
							>
								<div className="space-y-3">
									<Input
										aria-label="Name"
										id="account-name"
										onChange={(e) => setNameValue(e.target.value)}
										placeholder="Name"
										type="text"
										value={nameValue}
									/>
									<div className="relative">
										<span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground text-sm">
											@
										</span>
										<Input
											aria-label="Username"
											className="pl-7"
											id="account-username"
											onChange={(e) =>
												setUsernameValue(e.target.value.toLowerCase())
											}
											placeholder="username"
											type="text"
											value={usernameValue}
										/>
									</div>
								</div>
								<div className="mt-4 flex gap-2">
									<Button disabled={saving} size="sm" type="submit">
										Save
									</Button>
									<Button
										onClick={() => setEditing(false)}
										size="sm"
										type="button"
										variant="ghost"
									>
										Cancel
									</Button>
								</div>
							</form>
						) : (
							<div className="flex items-start justify-between">
								<div className="space-y-0.5">
									<p className="font-medium text-foreground text-sm">
										{user.name ?? "No name set"}
									</p>
									{user.username && (
										<p className="text-muted-foreground text-xs">
											@{user.username}
										</p>
									)}
									<p className="text-muted-foreground text-xs">{user.email}</p>
								</div>
								<Button
									onClick={() => setEditing(true)}
									size="sm"
									type="button"
									variant="outline"
								>
									Edit
								</Button>
							</div>
						)}
					</div>
				</div>

				<input
					accept="image/jpeg,image/png,image/webp,image/gif"
					className="hidden"
					onChange={handleAvatarChange}
					ref={fileInputRef}
					type="file"
				/>
			</div>

			<div className={PANEL}>
				<SignInMethods email={user.email} />
			</div>

			<div className={PANEL}>
				<h2 className={`${SECTION_TITLE} mb-4`}>Plan</h2>
				<div className="space-y-4">
					<div className="flex items-center justify-between">
						<div>
							<p className="text-foreground text-sm capitalize">
								{user.tier === "unavailable" ? "Plan unavailable" : user.tier}
							</p>
							{user.tier === "free" && (
								<p className="mt-0.5 text-muted-foreground text-xs">
									{FREE_LIMITS_SUMMARY}
								</p>
							)}
						</div>
						{user.tier === "free" && (
							<Link className={PRIMARY_ACTION} href="/pricing">
								Upgrade
							</Link>
						)}
					</div>

					{usage && (
						<div className="space-y-1.5">
							<div className="flex items-center justify-between">
								<p className="text-muted-foreground text-xs">Usage</p>
								<p className="text-muted-foreground text-xs">
									{usageLabel(pct)}
								</p>
							</div>
							<div className="h-2 w-full overflow-hidden rounded-full bg-background">
								<div
									className={`h-full rounded-full transition-all ${getUsageBarClass(pct)}`}
									style={{ width: `${pct}%` }}
								/>
							</div>
							<p className="text-muted-foreground/60 text-xs">
								{resetLabel} · searches + AI chats
							</p>
						</div>
					)}
				</div>
			</div>
		</PageShell>
	);
}
