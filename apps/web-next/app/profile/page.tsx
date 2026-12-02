import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getServerSession } from "@/src/lib/auth-server";
import { getDiceBearUrl } from "@/src/lib/avatar";

export const metadata: Metadata = {
	title: "Profile — Update Night",
};

interface RecentSave {
	entryId: string;
	kind: string;
	name: string;
	saveId: string;
	slug: string;
	tagline: string;
}

interface ProfileData {
	email: string;
	id: string;
	image: string | null;
	name: string | null;
	recentSaves: RecentSave[];
	role: string;
	saveCount: number;
	username: string | null;
}

const KIND_LABEL: Record<string, string> = {
	tool: "Tool",
	skill: "Skill",
	mcp: "MCP",
};

async function fetchSaveData(
	userId: string
): Promise<Pick<ProfileData, "saveCount" | "recentSaves">> {
	const { connectMongo, Save } = await import("@updatenight/db");
	await connectMongo();

	const [saveCount, recentSavesQuery] = await Promise.all([
		Save.countDocuments({ userId }),
		Save.find({ userId })
			.sort({ createdAt: -1 })
			.limit(6)
			.populate("entryId")
			.lean(),
	]);

	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
	const recentSaves = recentSavesQuery as any[];

	return {
		saveCount,
		recentSaves: recentSaves
			.filter((s) => s.entryId)
			.map((s) => {
				// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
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
}

export default async function ProfilePage() {
	const session = await getServerSession();
	if (!session) {
		redirect("/login");
	}

	const { saveCount, recentSaves } = await fetchSaveData(session.user.id);

	const profile: ProfileData = {
		id: session.user.id,
		name: session.user.name ?? null,
		username: session.user.username ?? null,
		email: session.user.email,
		image: session.user.image ?? null,
		role: session.user.role ?? "user",
		saveCount,
		recentSaves,
	};

	const handle = profile.username ?? profile.email.split("@")[0];
	const avatarSrc = profile.image ?? getDiceBearUrl(profile.name ?? "user");

	return (
		<div className="min-h-screen bg-background">
			<div className="px-4 pt-6 sm:px-6">
				<div className="relative h-72 w-full overflow-hidden rounded-2xl bg-muted sm:h-80">
					<div className="absolute inset-0 bg-gradient-to-br from-foreground/8 via-foreground/3 to-transparent" />
				</div>
			</div>

			<div className="mx-auto max-w-[600px]">
				<div className="relative px-4">
					<div className="flex items-end justify-between">
						<div className="-mt-14 flex h-[88px] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted sm:-mt-16 sm:h-24 sm:w-24">
							<Image
								alt={profile.name ?? "User"}
								className="h-full w-full object-cover"
								height={96}
								src={avatarSrc}
								width={96}
							/>
						</div>
						<div className="mt-3">
							<Link
								className="rounded-md bg-foreground px-3 py-1.5 text-background text-sm"
								href="/account"
							>
								Edit profile
							</Link>
						</div>
					</div>

					<div className="mt-3">
						<div className="flex items-center gap-2">
							<h1 className="font-extrabold text-foreground text-xl leading-tight">
								{profile.name ?? "No name set"}
							</h1>
							{profile.role !== "user" && (
								<span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-[10px] text-primary uppercase tracking-wide">
									{profile.role}
								</span>
							)}
						</div>
						<p className="text-foreground/40 text-sm">@{handle}</p>
					</div>

					<div className="mt-4 flex gap-5">
						<div className="flex items-baseline gap-1">
							<span className="font-bold text-[15px] text-foreground">
								{profile.saveCount}
							</span>
							<span className="text-[13px] text-foreground/45">Saved</span>
						</div>
					</div>
				</div>

				<div className="mt-4 flex border-foreground/10 border-b px-4">
					<div className="relative flex-1 pb-3 text-center font-semibold text-[15px] text-foreground">
						Library
						<span className="absolute inset-x-0 bottom-0 mx-auto h-1 w-16 rounded-full bg-primary" />
					</div>
				</div>

				<div className="px-4 py-4">
					{profile.recentSaves.length === 0 ? (
						<div className="py-16 text-center">
							<p className="mb-4 text-[15px] text-foreground/40">
								Nothing saved yet.
							</p>
							<Link
								className="rounded-full border border-border px-5 py-2 font-semibold text-foreground/70 text-sm transition-colors hover:bg-foreground/5"
								href="/tools"
							>
								Browse the catalog
							</Link>
						</div>
					) : (
						<>
							{profile.recentSaves.map((save) => (
								<Link
									className="group flex items-start gap-3 border-foreground/8 border-b py-3 transition-colors last:border-0 hover:bg-foreground/3"
									href={`/${save.kind}s/${save.slug}`}
									key={save.saveId}
								>
									<div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted font-bold text-[10px] text-foreground/50 uppercase tracking-wider">
										{(KIND_LABEL[save.kind] ?? save.kind).slice(0, 3)}
									</div>
									<div className="min-w-0 flex-1">
										<div className="flex items-center gap-2">
											<span className="font-semibold text-[15px] text-foreground transition-colors group-hover:text-foreground/70">
												{save.name}
											</span>
											<span className="rounded bg-foreground/8 px-1.5 py-0.5 text-[10px] text-foreground/40 uppercase">
												{save.kind}
											</span>
										</div>
										<p className="mt-0.5 line-clamp-2 text-[13px] text-foreground/50 leading-snug">
											{save.tagline}
										</p>
									</div>
								</Link>
							))}
							{profile.saveCount > 6 && (
								<div className="pt-4 text-center">
									<Link
										className="text-primary text-sm hover:underline"
										href="/library"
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
