import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start/server";

const fetchAdminUsers = createServerFn({ method: "GET" }).handler(async () => {
	try {
		const { connectMongo, User } = await import("@updatenight/db");
		await connectMongo();
		const users = await User.find({}).sort({ createdAt: -1 }).limit(100).lean();
		return users.map((u) => ({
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
			<h1 className="mb-6 font-semibold text-white text-xl">Users</h1>
			<div className="space-y-1">
				{users.map((user) => (
					<div
						className="flex items-center gap-3 rounded bg-white/5 px-4 py-3"
						key={user._id}
					>
						<span className="text-sm text-white">{user.email}</span>
						{user.name && (
							<span className="text-white/40 text-xs">{user.name}</span>
						)}
						<span className="ml-auto text-white/30 text-xs tabular-nums">
							{new Date(user.createdAt).toLocaleDateString("en-SG")}
						</span>
					</div>
				))}
				{users.length === 0 && (
					<div className="py-8 text-center text-sm text-white/40">
						No users yet.
					</div>
				)}
			</div>
		</div>
	);
}
