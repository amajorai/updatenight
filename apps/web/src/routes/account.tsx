import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "@/middleware/auth";

const fetchAccountData = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		const session = context.session;
		if (!session) {
			return {
				user: null as null | { email: string; name?: string; tier: string },
			};
		}
		return {
			user: {
				email: session.user.email,
				name: session.user.name,
				tier: "free",
			} as { email: string; name?: string; tier: string },
		};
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

	if (!user) {
		return (
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<p className="mb-4 text-sm text-white/60">
					Sign in to manage your account.
				</p>
				<Link
					className="inline-flex rounded bg-[#F5C518] px-5 py-2.5 font-semibold text-black text-sm transition-colors hover:bg-[#F5C518]/90"
					to="/login"
				>
					Sign in
				</Link>
			</div>
		);
	}

	return (
		<div className="container mx-auto max-w-2xl px-4 py-8">
			<h1 className="mb-8 font-semibold text-2xl text-white">Account</h1>

			<section className="mb-4 rounded-md bg-white/5 p-5">
				<h2 className="mb-3 font-semibold text-sm text-white/40 text-xs uppercase tracking-wider">
					Profile
				</h2>
				<div className="text-sm text-white">{user.name ?? "No name set"}</div>
				<div className="text-white/50 text-xs">{user.email}</div>
			</section>

			<section className="mb-4 rounded-md bg-white/5 p-5">
				<h2 className="mb-3 font-semibold text-white/40 text-xs uppercase tracking-wider">
					Plan
				</h2>
				<div className="flex items-center justify-between">
					<div>
						<span className="text-sm text-white capitalize">{user.tier}</span>
						{user.tier === "free" && (
							<p className="mt-0.5 text-white/40 text-xs">
								3 searches/day, 5 library saves
							</p>
						)}
					</div>
					{user.tier === "free" && (
						<Link
							className="rounded bg-[#F5C518] px-3 py-1.5 font-semibold text-black text-xs transition-colors hover:bg-[#F5C518]/90"
							to="/pricing"
						>
							Upgrade
						</Link>
					)}
				</div>
			</section>

			<section className="rounded-md bg-white/5 p-5">
				<h2 className="mb-3 font-semibold text-white/40 text-xs uppercase tracking-wider">
					Actions
				</h2>
				<div className="space-y-2">
					<button
						className="block w-full py-1 text-left text-sm text-white/60 transition-colors hover:text-white"
						onClick={() => {
							fetch("/api/auth/sign-out", { method: "POST" }).then(() => {
								window.location.href = "/";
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
