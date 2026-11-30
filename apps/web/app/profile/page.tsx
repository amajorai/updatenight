import type { CatalogEntryKind } from "@updatenight/types";
import { buttonVariants } from "@updatenight/ui/components/button";
import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { DiscoveryEntry } from "@/src/components/discovery";
import { getServerSession } from "@/src/lib/auth-server";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";
import { ProfileLibrary } from "./profile-library";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Profile",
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

interface ApiSave {
	_id: string;
	entryId: {
		_id: string;
		kind: CatalogEntryKind;
		slug: string;
		name: string;
		tagline: string;
		ogImage?: string;
		pricing?: string;
		categories?: string[];
		sponsored?: boolean;
		featured?: boolean;
		componentLibrarySlug?: string;
		componentSlug?: string;
	};
}

async function fetchSaveData(
	_userId: string
): Promise<Pick<ProfileData, "saveCount" | "recentSaves">> {
	try {
		const saves = await serverFetch<ApiSave[]>("/api/library");
		const validSaves = saves.filter((s) => s.entryId);

		const recentSaves: DiscoveryEntry[] = validSaves.slice(0, 6).map((s) => ({
			_id: s.entryId._id,
			kind: s.entryId.kind,
			slug: s.entryId.slug,
			name: s.entryId.name,
			tagline: s.entryId.tagline,
			ogImage: s.entryId.ogImage,
			pricing: (s.entryId.pricing ?? "free") as DiscoveryEntry["pricing"],
			categories: s.entryId.categories ?? [],
			sponsored: Boolean(s.entryId.sponsored),
			featured: Boolean(s.entryId.featured),
			componentLibrarySlug: s.entryId.componentLibrarySlug,
			componentSlug: s.entryId.componentSlug,
		}));

		return {
			saveCount: validSaves.length,
			recentSaves,
		};
	} catch {
		return { saveCount: 0, recentSaves: [] };
	}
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
