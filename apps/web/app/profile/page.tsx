import type { CatalogEntryKind, FollowStats } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { DiscoveryEntry } from "@/src/components/discovery";
import { ProfileStatsStrip } from "@/src/components/follows/profile-stats-strip";
import {
	SECONDARY_ACTION,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { PageShell } from "@/src/components/page-shell";
import { getServerSession } from "@/src/lib/auth-server";
import {
	type EntryMaker,
	entryGithub,
	entryMaker,
	entryOwnLogo,
} from "@/src/lib/catalog-entry";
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
		brand?: EntryMaker | null;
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
			logo: entryOwnLogo(s.entryId),
			github: entryGithub(s.entryId),
			pricing: (s.entryId.pricing ?? "free") as DiscoveryEntry["pricing"],
			categories: s.entryId.categories ?? [],
			sponsored: Boolean(s.entryId.sponsored),
			featured: Boolean(s.entryId.featured),
			componentLibrarySlug: s.entryId.componentLibrarySlug,
			componentSlug: s.entryId.componentSlug,
			brand: entryMaker(s.entryId),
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
		redirect("/login?redirect=%2Fprofile");
	}

	const [{ saveCount, recentSaves }, stats] = await Promise.all([
		fetchSaveData(session.user.id),
		serverFetch<FollowStats>("/api/follow-stats/person?days=30").catch(
			() => null
		),
	]);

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

	return (
		<div>
			<PageShell className="pb-0 sm:px-8">
				<header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
					<div className="flex min-w-0 items-end gap-5">
						<div className="size-20 shrink-0 overflow-hidden rounded-[22px] bg-frame ring-1 ring-black/[0.06] sm:size-24 dark:ring-white/[0.08]">
							<UserAvatar
								className="h-full w-full rounded-none"
								image={profile.image}
								name={profile.name}
							/>
						</div>
						<div className="min-w-0">
							<h1 className="break-words font-display font-normal text-[40px] text-foreground leading-[0.95] tracking-[-0.01em] sm:text-[52px]">
								{profile.name ?? "No name set"}
							</h1>
							<p className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-foreground/45">
								<span>@{handle}</span>
								{profile.role !== "user" && (
									<span className={`${TAG} h-6 capitalize`}>
										{profile.role}
									</span>
								)}
							</p>
						</div>
					</div>
					<div className="flex flex-wrap items-center gap-3">
						<p className="text-[14px] text-foreground/50">
							<span className="font-medium text-foreground tabular-nums">
								{profile.saveCount}
							</span>{" "}
							saved
						</p>
						<Link className={SECONDARY_ACTION} href="/portfolio/stats">
							<BarChart3 aria-hidden="true" className="size-4" />
							Stats
						</Link>
						<Link className={SECONDARY_ACTION} href="/account">
							Edit profile
						</Link>
					</div>
				</header>
				<ProfileStatsStrip stats={stats} />
			</PageShell>
			<div className="mt-4">
				<ProfileLibrary
					entries={profile.recentSaves}
					saveCount={profile.saveCount}
				/>
			</div>
		</div>
	);
}
