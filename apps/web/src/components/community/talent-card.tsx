import type { PublicBuilderProfile } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { MapPin } from "lucide-react";
import Link from "next/link";
import {
	AVATAR,
	PANEL_HOVER,
	TAG,
} from "@/src/components/gallery/gallery-classes";

/** A builder in a soft frame: a big initial, the name, then what they do. */
export function TalentCard({ profile }: { profile: PublicBuilderProfile }) {
	let skills = profile.skills.slice(0, 4);
	if (skills.length === 0) {
		skills = ["Software"];
	}
	return (
		<article className={`${PANEL_HOVER} relative flex flex-col p-5 sm:p-6`}>
			<div className="flex items-start justify-between gap-3">
				<span
					className={cn(AVATAR, "size-14 bg-background font-display text-2xl")}
				>
					{profile.displayName.slice(0, 1).toUpperCase()}
				</span>
				{profile.openToWork && (
					<span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-background px-2.5 font-medium text-[11.5px] text-foreground shadow-sm">
						<span className="size-1.5 rounded-full bg-emerald-500" />
						Open to work
					</span>
				)}
			</div>
			<h3 className="mt-5 font-display text-[28px] text-foreground leading-none">
				<Link
					className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
					href={`/people/${profile.handle}`}
				>
					{profile.displayName}
				</Link>
			</h3>
			<p className="mt-1.5 truncate text-[12.5px] text-foreground/60">
				@{profile.handle}
			</p>
			<p className="mt-4 line-clamp-1 font-medium text-[14px]">
				{profile.headline || "Independent software builder"}
			</p>
			{profile.location && (
				<p className="mt-1 flex items-center gap-1.5 text-[13px] text-foreground/60">
					<MapPin aria-hidden="true" className="size-3.5" />
					{profile.location}
				</p>
			)}
			<p className="mt-3 line-clamp-2 min-h-10 text-[13.5px] text-foreground/60 leading-relaxed">
				{profile.bio || "Building software and sharing the process."}
			</p>
			<div className="mt-4 flex flex-wrap gap-1.5">
				{skills.map((skill) => (
					<span className={cn(TAG, "bg-background")} key={skill}>
						{skill}
					</span>
				))}
			</div>
			<p className="mt-5 text-[13px] text-foreground/60">
				{profile.projectCount ?? 0}{" "}
				{profile.projectCount === 1 ? "project" : "projects"}
			</p>
		</article>
	);
}
