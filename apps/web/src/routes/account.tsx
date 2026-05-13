import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";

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
					tier: string;
				},
			};
		}
		return {
			user: {
				email: session.user.email,
				name: session.user.name,
				username: (session.user as { username?: string }).username ?? "",
				tier: "free",
			} as { email: string; name?: string; username?: string; tier: string },
		};
	});

const updateProfile = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { name: string; username: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { connectMongo, User } = await import("@updatenight/db");
		await connectMongo();
		await User.findByIdAndUpdate(context.session.user.id, {
			name: data.name,
			username: data.username,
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
	const navigate = useNavigate();
	const [editing, setEditing] = useState(false);
	const [nameValue, setNameValue] = useState(user?.name ?? "");
	const [usernameValue, setUsernameValue] = useState(user?.username ?? "");
	const [saving, setSaving] = useState(false);

	if (!user) {
		return (
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<p className="mb-4 text-sm text-foreground/60">
					Sign in to manage your account.
				</p>
				<Link
					className="inline-flex rounded bg-[#F5C518] px-5 py-2.5 font-medium text-black text-sm transition-colors hover:bg-[#F5C518]/90"
					to="/login"
				>
					Sign in
				</Link>
			</div>
		);
	}

	return (
		<div className="container mx-auto max-w-2xl px-4 py-8">
			<h1 className="mb-8 font-medium text-2xl text-foreground">Account</h1>

			<section className="mb-4 rounded-md bg-foreground/5 p-5">
				<h2 className="mb-3 font-medium text-foreground/40 text-xs uppercase tracking-wider">
					Profile
				</h2>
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
							<div>
								<label className="mb-1 block text-foreground/50 text-xs" htmlFor="account-name">
									Name
								</label>
								<input
									className="w-full rounded bg-foreground/8 px-3 py-1.5 text-sm text-foreground border border-foreground/15 focus:outline-none focus:border-[#F5C518]/50"
									id="account-name"
									onChange={(e) => setNameValue(e.target.value)}
									type="text"
									value={nameValue}
								/>
							</div>
							<div>
								<label className="mb-1 block text-foreground/50 text-xs" htmlFor="account-username">
									Username
								</label>
								<div className="relative">
									<span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-foreground/40 text-sm">
										@
									</span>
									<input
										className="w-full rounded bg-foreground/8 py-1.5 pr-3 pl-7 text-sm text-foreground border border-foreground/15 focus:outline-none focus:border-[#F5C518]/50"
										id="account-username"
										onChange={(e) =>
											setUsernameValue(e.target.value.toLowerCase())
										}
										type="text"
										value={usernameValue}
									/>
								</div>
							</div>
						</div>
						<div className="mt-3 flex gap-2">
							<button
								className="rounded bg-[#F5C518] px-3 py-1 font-medium text-black text-xs"
								disabled={saving}
								type="submit"
							>
								Save
							</button>
							<button
								className="rounded bg-foreground/8 px-3 py-1 text-foreground/60 text-xs"
								onClick={() => setEditing(false)}
								type="button"
							>
								Cancel
							</button>
						</div>
					</form>
				) : (
					<div className="flex items-center justify-between">
						<div>
							<div className="text-sm text-foreground">
								{user.name ?? "No name set"}
							</div>
							{user.username && (
								<div className="text-foreground/50 text-xs">@{user.username}</div>
							)}
							<div className="text-foreground/40 text-xs">{user.email}</div>
						</div>
						<button
							className="rounded bg-foreground/8 px-3 py-1.5 text-foreground/60 text-xs hover:text-foreground"
							onClick={() => setEditing(true)}
							type="button"
						>
							Edit
						</button>
					</div>
				)}
			</section>

			<section className="mb-4 rounded-md bg-foreground/5 p-5">
				<h2 className="mb-3 font-medium text-foreground/40 text-xs uppercase tracking-wider">
					Plan
				</h2>
				<div className="flex items-center justify-between">
					<div>
						<span className="text-sm text-foreground capitalize">
							{user.tier}
						</span>
						{user.tier === "free" && (
							<p className="mt-0.5 text-foreground/40 text-xs">
								3 searches/day, 5 library saves
							</p>
						)}
					</div>
					{user.tier === "free" && (
						<Link
							className="rounded bg-[#F5C518] px-3 py-1.5 font-medium text-black text-xs transition-colors hover:bg-[#F5C518]/90"
							to="/pricing"
						>
							Upgrade
						</Link>
					)}
				</div>
			</section>

			<section className="rounded-md bg-foreground/5 p-5">
				<h2 className="mb-3 font-medium text-foreground/40 text-xs uppercase tracking-wider">
					Actions
				</h2>
				<div className="space-y-2">
					<button
						className="block w-full py-1 text-left text-sm text-foreground/60 transition-colors hover:text-foreground"
						onClick={() => {
							authClient.signOut({
								fetchOptions: {
									onSuccess: () => navigate({ to: "/" }),
								},
							});
						}}
						type="button"
					>
						Sign out
					</button>
				</div>
			</section>
		</div>
	);
}
