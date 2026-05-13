import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "@/middleware/auth";

const fetchProfile = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		if (!context.session) return null;
		const u = context.session.user;
		const { connectMongo, Save } = await import("@updatenight/db");
		await connectMongo();

		const saveCount = await Save.countDocuments({ userId: u.id });

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const recentSaves = (await Save.find({ userId: u.id })
			.sort({ createdAt: -1 })
			.limit(6)
			.populate("entryId")
			.lean()) as any[];

		return {
			id: u.id,
			name: (u as unknown as { name?: string }).name ?? null,
			username: (u as unknown as { username?: string }).username ?? null,
			email: u.email,
			image: (u as unknown as { image?: string }).image ?? null,
			role: (u as unknown as { role?: string }).role ?? "user",
			saveCount,
			recentSaves: recentSaves
				.filter((s) => s.entryId)
				.map((s) => {
					// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
					const entry = s.entryId as any;
					return {
						saveId: s._id.toString(),
						entryId: entry._id.toString(),
						kind: entry.kind as string,
						slug: entry.slug as string,
						name: entry.name as string,
						tagline: entry.tagline as string,
					};
				}),
		};
	});

export const Route = createFileRoute("/profile")({
	loader: async () => {
		const profile = await fetchProfile();
		if (!profile) {
			throw redirect({ to: "/login" });
		}
		return profile;
	},
	head: () => ({
		meta: [{ title: "Profile — Update Night" }],
	}),
	component: ProfilePage,
});

function ProfileAvatar({
	name,
	image,
}: {
	name?: string | null;
	image?: string | null;
}) {
	const initial = name?.[0]?.toUpperCase() ?? "?";
	if (image) {
		return (
			<img
				alt={name ?? "User"}
				className="h-full w-full object-cover"
				src={image}
			/>
		);
	}
	return (
		<span className="text-2xl font-bold text-[#F5C518]">{initial}</span>
	);
}

const KIND_LABEL: Record<string, string> = {
	tool: "Tool",
	skill: "Skill",
	mcp: "MCP",
};

function ProfilePage() {
	const profile = Route.useLoaderData();
	const handle = profile.username ?? profile.email.split("@")[0];

	return (
		<div className="min-h-screen bg-background">
			{/* Banner — full width, detached from top with padding, rounded */}
			<div className="px-4 pt-6 sm:px-6">
				<div className="relative h-72 w-full overflow-hidden rounded-2xl bg-[#F5C518]/10 sm:h-80">
					<div className="absolute inset-0 bg-gradient-to-br from-[#F5C518]/20 via-[#F5C518]/5 to-transparent" />
				</div>
			</div>

			<div className="mx-auto max-w-[600px]">
				{/* Avatar + Edit button row */}
				<div className="relative px-4">
					<div className="flex items-end justify-between">
						{/* Avatar — overlaps banner */}
						<div className="-mt-14 flex h-[88px] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-background bg-[#1a1a1a] sm:-mt-16 sm:h-24 sm:w-24">
							<ProfileAvatar image={profile.image} name={profile.name} />
						</div>
						{/* Edit profile button */}
						<div className="mt-3">
							<Link
								className="rounded-full border border-foreground/20 px-4 py-1.5 text-sm font-semibold text-foreground transition-colors hover:bg-foreground/8"
								to="/account"
							>
								Edit profile
							</Link>
						</div>
					</div>

					{/* Name + handle + role badge */}
					<div className="mt-3">
						<div className="flex items-center gap-2">
							<h1 className="text-xl font-extrabold leading-tight text-foreground">
								{profile.name ?? "No name set"}
							</h1>
							{profile.role !== "user" && (
								<span className="rounded-full bg-[#F5C518]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#F5C518]">
									{profile.role}
								</span>
							)}
						</div>
						<p className="text-xl font-extrabold leading-tight text-foreground/40">@{handle}</p>
					</div>

					{/* Stats row */}
					<div className="mt-4 flex gap-5">
						<div className="flex items-baseline gap-1">
							<span className="text-[15px] font-bold text-foreground">
								{profile.saveCount}
							</span>
							<span className="text-[13px] text-foreground/45">Saved</span>
						</div>
					</div>
				</div>

				{/* Tab bar */}
				<div className="mt-4 flex border-b border-foreground/10 px-4">
					<div className="relative flex-1 pb-3 text-center text-[15px] font-semibold text-foreground">
						Library
						<span className="absolute inset-x-0 bottom-0 mx-auto h-1 w-16 rounded-full bg-[#F5C518]" />
					</div>
				</div>

				{/* Library content */}
				<div className="px-4 py-4">
					{profile.recentSaves.length === 0 ? (
						<div className="py-16 text-center">
							<p className="mb-4 text-[15px] text-foreground/40">
								Nothing saved yet.
							</p>
							<Link
								className="rounded-full border border-[#F5C518]/50 px-5 py-2 text-sm font-semibold text-[#F5C518] transition-colors hover:bg-[#F5C518]/10"
								to="/tools"
							>
								Browse the catalog
							</Link>
						</div>
					) : (
						<>
							{profile.recentSaves.map((save) => (
								<Link
									className="group flex items-start gap-3 border-b border-foreground/8 py-3 transition-colors last:border-0 hover:bg-foreground/3"
									key={save.saveId}
									params={{ slug: save.slug }}
									to={`/${save.kind}s/$slug` as "/tools/$slug"}
								>
									{/* Kind icon placeholder */}
									<div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F5C518]/10 text-[10px] font-bold uppercase tracking-wider text-[#F5C518]">
										{(KIND_LABEL[save.kind] ?? save.kind).slice(0, 3)}
									</div>
									<div className="min-w-0 flex-1">
										<div className="flex items-center gap-2">
											<span className="text-[15px] font-semibold text-foreground transition-colors group-hover:text-[#F5C518]">
												{save.name}
											</span>
											<span className="rounded bg-foreground/8 px-1.5 py-0.5 text-[10px] uppercase text-foreground/40">
												{save.kind}
											</span>
										</div>
										<p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-foreground/50">
											{save.tagline}
										</p>
									</div>
								</Link>
							))}
							{profile.saveCount > 6 && (
								<div className="pt-4 text-center">
									<Link
										className="text-[#F5C518] text-sm hover:underline"
										to="/library"
									>
										View all {profile.saveCount} saved →
									</Link>
								</div>
							)}
						</>
					)}
				</div>
			</div>
		</div>
	);
}
