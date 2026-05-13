import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "@/middleware/auth";

const checkAdmin = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		const session = context.session;
		if (!session) return { isAdmin: false };
		const role = (session.user as { role?: string }).role ?? "user";
		return { isAdmin: role === "admin" || role === "editor" };
	});

export const Route = createFileRoute("/admin")({
	loader: () => checkAdmin(),
	component: AdminLayout,
});

function AdminLayout() {
	const { isAdmin } = Route.useLoaderData();

	if (!isAdmin) {
		return (
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<p className="mb-4 text-sm text-foreground/60">
					Admin access required.
				</p>
				<Link
					className="inline-flex rounded bg-[#F5C518] px-5 py-2.5 font-medium text-black text-sm"
					search={{ next: "/admin" }}
					to="/login"
				>
					Sign in
				</Link>
			</div>
		);
	}

	return (
		<div className="flex min-h-[calc(100svh-56px)]">
			<aside className="w-48 shrink-0 bg-foreground/3 p-4">
				<nav className="space-y-1 text-sm">
					{[
						{ label: "Entries", href: "/admin/entries" },
						{ label: "News", href: "/admin/news" },
						{ label: "Scrape inbox", href: "/admin/scrape" },
						{ label: "Bulk paste", href: "/admin/ingest/bulk" },
						{ label: "Sponsorships", href: "/admin/sponsorships" },
						{ label: "Users", href: "/admin/users" },
					].map(({ label, href }) => (
						<Link
							className="block rounded px-3 py-1.5 text-foreground/60 transition-colors hover:bg-foreground/8 hover:text-foreground"
							key={href}
							to={href as "/admin"}
						>
							{label}
						</Link>
					))}
				</nav>
			</aside>
			<main className="flex-1 p-6">
				<Outlet />
			</main>
		</div>
	);
}
