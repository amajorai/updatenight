import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { FREE_LIMITS_SUMMARY } from "@updatenight/config/pricing-tiers";
import { env } from "@updatenight/env/web";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Input } from "@updatenight/ui/components/input";
import { Progress } from "@updatenight/ui/components/progress";
import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import { useRef, useState } from "react";
import { sileo } from "sileo";
import { PageHeader } from "@/components/page-header";

import { authMiddleware } from "@/middleware/auth";

const fetchAccountData = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		const session = context.session;
		if (!session) {
			return {
				user: null as null | {
					email: string;
					name?: string;
					username?: string;
					image?: string | null;
					tier: string;
				},
				usage: null as null | {
					searchWindowUsed: number;
					searchWindowLimit: number;
					searchWindowHours: number;
					searchWindowResetAt: string | null;
					chatWindowUsed: number;
					chatWindowLimit: number;
					chatWindowHours: number;
					chatWindowResetAt: string | null;
					searchCostWeight: number;
					chatCostWeight: number;
				},
			};
		}

		const [
			{ connectMongo, Subscription, client },
			{ QUOTA_WINDOW_HOURS, tierOfSubscription, tierQuota },
		] =
			await Promise.all([
				import("@updatenight/db"),
				import("@updatenight/config"),
			]);
		await connectMongo();

		const userId = session.user.id;
		const sub = (await Subscription.findOne({ userId }).lean()) as {
			currentPeriodEnd?: Date | null;
			expiresAt?: Date | null;
			tier?: string;
			status?: string;
		} | null;
		// The same resolution as the API: an ended or unknown plan is free.
		const tier = tierOfSubscription(sub);

		const db = client.db();

		const userDoc = await db
			.collection("user")
			.findOne({ _id: userId });
		const personalOrgId = userDoc?.personalOrgId as string | undefined;
		const orgDoc = personalOrgId
			? await db.collection("organization").findOne({ id: personalOrgId })
			: null;

		const limits = tierQuota(tier);
		const now = Date.now();

		const searchWindowMs = QUOTA_WINDOW_HOURS * 3_600_000;
		const rawSearchStart = orgDoc?.searchWindowStart as string | undefined;
		const searchWindowStart = rawSearchStart ? new Date(rawSearchStart) : null;
		const searchExpired =
			!searchWindowStart || now - searchWindowStart.getTime() >= searchWindowMs;
		const searchWindowUsed = searchExpired
			? 0
			: ((orgDoc?.searchWindowUsed as number) ?? 0);
		const searchWindowResetAt = searchExpired
			? null
			: new Date(searchWindowStart.getTime() + searchWindowMs).toISOString();

		const chatWindowMs = QUOTA_WINDOW_HOURS * 3_600_000;
		const rawChatStart = orgDoc?.chatWindowStart as string | undefined;
		const chatWindowStart = rawChatStart ? new Date(rawChatStart) : null;
		const chatExpired =
			!chatWindowStart || now - chatWindowStart.getTime() >= chatWindowMs;
		const chatWindowUsed = chatExpired
			? 0
			: ((orgDoc?.chatWindowUsed as number) ?? 0);
		const chatWindowResetAt = chatExpired
			? null
			: new Date(chatWindowStart.getTime() + chatWindowMs).toISOString();

		const usage = {
			searchWindowUsed,
			searchWindowLimit: limits.searchPerDay,
			searchWindowHours: QUOTA_WINDOW_HOURS,
			searchWindowResetAt,
			chatWindowUsed,
			// Free accounts have a weekly chat trial and no daily limit.
			chatWindowLimit: limits.chatPerDay ?? limits.chatPerWeek,
			chatWindowHours: QUOTA_WINDOW_HOURS,
			chatWindowResetAt,
			searchCostWeight: limits.searchCostWeight,
			chatCostWeight: limits.chatCostWeight,
		};

		return {
			user: {
				email: session.user.email,
				name: session.user.name,
				username: (session.user as { username?: string }).username ?? "",
				image: (session.user as { image?: string | null }).image ?? null,
				tier,
			} as {
				email: string;
				name?: string;
				username?: string;
				image?: string | null;
				tier: string;
			},
			usage,
		};
	});

const updateProfile = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { name: string; username: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		await auth.api.updateUser({
			body: { name: data.name, username: data.username },
			headers: context.headers,
		});
		return { ok: true };
	});

export const Route = createFileRoute("/account")({
	loader: () => fetchAccountData(),
	head: () => ({
		meta: [{ title: "Account — Update Night" }],
	}),
	component: AccountPage,
});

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
	if (totalLimit === 0) return 0;
	return Math.min(100, Math.round((totalUsed / totalLimit) * 100));
}

function usageLabel(pct: number): string {
	if (pct === 0) return "No usage";
	if (pct < 30) return "Light usage";
	if (pct < 60) return "Moderate usage";
	if (pct < 90) return "Heavy usage";
	return "Near limit";
}

function formatResetIn(resetAt: string | null, windowHours: number): string {
	if (!resetAt) return `Resets after ${windowHours}h of first use`;
	const ms = new Date(resetAt).getTime() - Date.now();
	if (ms <= 0) return "Resetting…";
	const h = Math.floor(ms / 3_600_000);
	const m = Math.floor((ms % 3_600_000) / 60_000);
	if (h > 0) return `Resets in ${h}h ${m}m`;
	return `Resets in ${m}m`;
}

function AccountPage() {
	const { user, usage } = Route.useLoaderData();
	const router = useRouter();
	const [editing, setEditing] = useState(false);
	const [nameValue, setNameValue] = useState(user?.name ?? "");
	const [usernameValue, setUsernameValue] = useState(user?.username ?? "");
	const [saving, setSaving] = useState(false);
	const [avatarUploading, setAvatarUploading] = useState(false);
	const [localImage, setLocalImage] = useState<string | null | undefined>(
		user?.image
	);
	const fileInputRef = useRef<HTMLInputElement>(null);

	async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		if (!file) return;
		setAvatarUploading(true);
		try {
			const formData = new FormData();
			formData.append("avatar", file);
			const res = await fetch(`${env.VITE_SERVER_URL}/api/profile/avatar`, {
				method: "POST",
				credentials: "include",
				body: formData,
			});
			if (!res.ok) {
				let msg = "Upload failed";
				try {
					const body = (await res.json()) as { error?: string };
					msg = body.error ?? msg;
				} catch {}
				sileo.error({ title: "Upload failed", description: msg });
				return;
			}
			const data = (await res.json()) as { image?: string };
			setLocalImage(data.image ?? null);
			sileo.success({ title: "Avatar updated" });
			await router.invalidate();
		} catch (err) {
			sileo.error({
				title: "Upload failed",
				description: err instanceof Error ? err.message : "Network error",
			});
		} finally {
			setAvatarUploading(false);
			if (fileInputRef.current) fileInputRef.current.value = "";
		}
	}

	async function handleAvatarRemove() {
		setAvatarUploading(true);
		try {
			const res = await fetch(`${env.VITE_SERVER_URL}/api/profile/avatar`, {
				method: "DELETE",
				credentials: "include",
			});
			if (!res.ok) {
				let msg = "Remove failed";
				try {
					const body = (await res.json()) as { error?: string };
					msg = body.error ?? msg;
				} catch {}
				sileo.error({ title: "Remove failed", description: msg });
				return;
			}
			setLocalImage(null);
			sileo.success({ title: "Avatar removed" });
			await router.invalidate();
		} catch (err) {
			sileo.error({
				title: "Remove failed",
				description: err instanceof Error ? err.message : "Network error",
			});
		} finally {
			setAvatarUploading(false);
		}
	}

	if (!user) {
		return (
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<p className="mb-4 text-sm text-muted-foreground">
					Sign in to manage your account.
				</p>
				<Link className={buttonVariants()} to="/login">
					Sign in
				</Link>
			</div>
		);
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
		<div className="container mx-auto max-w-2xl space-y-4 px-4 py-8">
			<div className="mb-6">
				<PageHeader title="Account" />
			</div>

			{/* Profile + Avatar merged */}
			<Card size="sm">
				<CardHeader>
					<CardTitle>Profile</CardTitle>
				</CardHeader>
				<CardContent>
					<div className="flex items-start gap-4">
						{/* Avatar with dropdown */}
						<DropdownMenu>
							<DropdownMenuTrigger
								className="shrink-0 cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
								disabled={avatarUploading}
							>
								<div className="relative h-14 w-14 overflow-hidden rounded-full">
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
							</DropdownMenuTrigger>
							<DropdownMenuContent align="start">
								<DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
									Change avatar
								</DropdownMenuItem>
								{localImage && (
									<DropdownMenuItem
										className="text-destructive focus:text-destructive"
										onClick={handleAvatarRemove}
									>
										Remove avatar
									</DropdownMenuItem>
								)}
							</DropdownMenuContent>
						</DropdownMenu>

						{/* Profile fields */}
						<div className="flex-1">
							{editing ? (
								<form
									onSubmit={async (e) => {
										e.preventDefault();
										setSaving(true);
										try {
											await updateProfile({
												data: { name: nameValue, username: usernameValue },
											});
											setEditing(false);
										} finally {
											setSaving(false);
										}
									}}
								>
									<div className="space-y-3">
										<Input
											id="account-name"
											inputSize="xl"
											onChange={(e) => setNameValue(e.target.value)}
											placeholder="Name"
											type="text"
											value={nameValue}
										/>
										<div className="relative">
											<span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted-foreground text-sm">
												@
											</span>
											<Input
												className="pl-8"
												id="account-username"
												inputSize="xl"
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
											size="sm"
											type="button"
											variant="ghost"
											onClick={() => setEditing(false)}
										>
											Cancel
										</Button>
									</div>
								</form>
							) : (
								<div className="flex items-start justify-between">
									<div className="space-y-0.5">
										<p className="text-sm font-medium text-foreground">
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
										size="sm"
										variant="outline"
										onClick={() => setEditing(true)}
									>
										Edit
									</Button>
								</div>
							)}
						</div>
					</div>

					<Input
						accept="image/jpeg,image/png,image/webp,image/gif"
						className="hidden"
						onChange={handleAvatarChange}
						ref={fileInputRef}
						type="file"
					/>
				</CardContent>
			</Card>

			{/* Plan */}
			<Card size="sm">
				<CardHeader>
					<CardTitle>Plan</CardTitle>
				</CardHeader>
				<CardContent className="space-y-4">
					<div className="flex items-center justify-between">
						<div>
							<p className="text-sm text-foreground capitalize">{user.tier}</p>
							{user.tier === "free" && (
								<p className="mt-0.5 text-muted-foreground text-xs">
									{FREE_LIMITS_SUMMARY}
								</p>
							)}
						</div>
						{user.tier === "free" && (
							<Link className={buttonVariants({ size: "sm" })} to="/pricing">
								Upgrade
							</Link>
						)}
					</div>

					{usage && (
						<div className="space-y-1.5">
							<div className="flex items-center justify-between">
								<p className="text-xs text-muted-foreground">Usage</p>
								<p className="text-xs text-muted-foreground">{usageLabel(pct)}</p>
							</div>
							<Progress
								className={
									pct >= 90
										? "[&>div]:bg-destructive"
										: pct >= 60
											? "[&>div]:bg-muted-foreground"
											: undefined
								}
								value={pct}
							/>
							<p className="text-xs text-muted-foreground/60">
								{resetLabel} · searches + AI chats
							</p>
						</div>
					)}
				</CardContent>
			</Card>
		</div>
	);
}
