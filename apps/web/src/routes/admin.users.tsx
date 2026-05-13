import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const fetchAdminUsers = createServerFn({ method: "GET" }).handler(async () => {
	try {
		const { connectMongo, User } = await import("@updatenight/db");
		await connectMongo();
		const rawUsers = await User.find({}).sort({ createdAt: -1 }).limit(100).lean();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		return (rawUsers as any[]).map((u) => ({
			_id: u._id.toString(),
			email: u.email,
			name: u.name,
			createdAt: u.createdAt.toISOString(),
		}));
	} catch {
		return [];
	}
});

export const Route = createFileRoute("/admin/users")({
	loader: () => fetchAdminUsers(),
	component: AdminUsers,
});

function AdminUsers() {
	const users = Route.useLoaderData();

	return (
		<div>
			<h1 className="mb-6 font-medium text-foreground text-xl">Users</h1>
			<div className="space-y-1">
				{users.map((user) => (
					<div
						className="flex items-center gap-3 rounded bg-foreground/5 px-4 py-3"
						key={user._id}
					>
						<span className="text-sm text-foreground">{user.email}</span>
						{user.name && (
							<span className="text-foreground/40 text-xs">{user.name}</span>
						)}
						<span className="ml-auto text-foreground/30 text-xs tabular-nums">
							{new Date(user.createdAt).toLocaleDateString("en-SG")}
						</span>
					</div>
				))}
				{users.length === 0 && (
					<div className="py-8 text-center text-sm text-foreground/40">
						No users yet.
					</div>
				)}
			</div>
		</div>
	);
}
