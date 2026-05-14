import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { sileo } from "sileo";

import { getDiceBearUrl } from "@/lib/avatar";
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
			};
		}
		return {
			user: {
				email: session.user.email,
				name: session.user.name,
				username: (session.user as { username?: string }).username ?? "",
				image: (session.user as { image?: string | null }).image ?? null,
				tier: "free",
			} as { email: string; name?: string; username?: string; image?: string | null; tier: string },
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

function AccountPage() {
	const { user } = Route.useLoaderData();
	const router = useRouter();
	const [editing, setEditing] = useState(false);
	const [nameValue, setNameValue] = useState(user?.name ?? "");
	const [usernameValue, setUsernameValue] = useState(user?.username ?? "");
	const [saving, setSaving] = useState(false);
	const [avatarUploading, setAvatarUploading] = useState(false);
	const [localImage, setLocalImage] = useState<string | null | undefined>(user?.image);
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
					const body = await res.json() as { error?: string };
					msg = body.error ?? msg;
				} catch {}
				sileo.error({ title: "Upload failed", description: msg });
				return;
			}
			const data = await res.json() as { image?: string };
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
					const body = await res.json() as { error?: string };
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

	return (
		<div className="container mx-auto max-w-2xl space-y-4 px-4 py-8">
			<h1 className="mb-6 font-semibold text-2xl text-foreground">Account</h1>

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

					<input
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
				<CardContent>
					<div className="flex items-center justify-between">
						<div>
							<p className="text-sm text-foreground capitalize">{user.tier}</p>
							{user.tier === "free" && (
								<p className="mt-0.5 text-muted-foreground text-xs">
									3 searches/day · 5 library saves
								</p>
							)}
						</div>
						{user.tier === "free" && (
							<Link className={buttonVariants({ size: "sm" })} to="/pricing">
								Upgrade
							</Link>
						)}
					</div>
				</CardContent>
			</Card>
		</div>
	);
}
