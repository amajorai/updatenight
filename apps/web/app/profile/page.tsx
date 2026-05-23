import { buttonVariants } from "@updatenight/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { DiscoveryEntry } from "@/src/components/discovery";
import { getServerSession } from "@/src/lib/auth-server";
import { getDiceBearUrl } from "@/src/lib/avatar";
import { ProfileLibrary } from "./profile-library";

export const metadata: Metadata = {
	title: "Profile — Update Night",
};

interface ProfileData {
	email: string;
	id: string;
	image: string | null;
	name: string | null;
	recentSaves: DiscoveryEntry[];
	role: string;
	saveCount: number;
	username: string | null;
}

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
					_id: entry._id.toString(),
					kind: entry.kind as DiscoveryEntry["kind"],
					slug: entry.slug as string,
					name: entry.name as string,
					tagline: entry.tagline as string,
					ogImage: entry.ogImage as string | undefined,
					pricing: (entry.pricing ?? "free") as DiscoveryEntry["pricing"],
					categories: (entry.categories ?? []) as string[],
					sponsored: Boolean(entry.sponsored),
					featured: Boolean(entry.featured),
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
							{/* biome-ignore lint/performance/noImgElement: external/dynamic avatar URL */}
							{/* biome-ignore lint/correctness/useImageSize: size controlled via className prop */}
							<img
								alt={profile.name ?? "User"}
								className="h-full w-full object-cover"
								src={avatarSrc}
							/>
						</div>
						<div className="mt-3">
							<Link
								className={buttonVariants({ variant: "default", size: "sm" })}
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
			</div>

			<div className="py-4">
				<ProfileLibrary
					entries={profile.recentSaves}
					saveCount={profile.saveCount}
				/>
			</div>
		</div>
	);
}
