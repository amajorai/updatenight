import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
	ClipboardList,
	Database,
	DollarSign,
	Inbox,
	Newspaper,
	Users,
} from "lucide-react";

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

const adminLinks = [
	{ label: "Entries", href: "/admin/entries", icon: Database },
	{ label: "News", href: "/admin/news", icon: Newspaper },
	{ label: "Scrape inbox", href: "/admin/scrape", icon: Inbox },
	{ label: "Bulk paste", href: "/admin/ingest/bulk", icon: ClipboardList },
	{ label: "Sponsorships", href: "/admin/sponsorships", icon: DollarSign },
	{ label: "Users", href: "/admin/users", icon: Users },
] as const;

function AdminLayout() {
	const loaderData = Route.useLoaderData();
	const isAdmin = loaderData?.isAdmin ?? false;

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
		<div className="flex flex-1 gap-4">
			<aside className="w-52 shrink-0 px-2 pt-1">
				<p className="mb-3 px-3 font-medium text-foreground/40 text-xs uppercase tracking-wider">
					Admin
				</p>
				<nav className="space-y-0.5 text-sm">
					{adminLinks.map(({ label, href, icon: Icon }) => (
						<Link
							className="flex items-center gap-2.5 rounded-md px-3 py-1.5 text-foreground/60 transition-colors hover:bg-foreground/5 hover:text-foreground"
							key={href}
							to={href as "/admin"}
						>
							<Icon className="h-3.5 w-3.5" />
							{label}
						</Link>
					))}
				</nav>
			</aside>
			<div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-foreground/[0.06] bg-background dark:bg-foreground/[0.02]">
				<main className="flex-1 overflow-y-auto p-6">
					<Outlet />
				</main>
			</div>
		</div>
	);
}
