import type { PublicBuilderProfile } from "@updatenight/types";
import { ArrowUpRight, MapPin, Sparkles } from "lucide-react";
import Link from "next/link";

export function TalentCard({ profile }: { profile: PublicBuilderProfile }) {
	return (
		<article className="flex flex-col rounded-2xl border border-border/70 bg-card p-5 transition-colors hover:border-foreground/20">
			<div className="flex items-start justify-between gap-3">
				<div className="flex min-w-0 items-center gap-3">
					<div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-foreground/10 to-foreground/5 font-semibold text-foreground/70">
						{profile.displayName.slice(0, 1).toUpperCase()}
					</div>
					<div className="min-w-0">
						<Link
							className="block truncate font-semibold text-sm hover:underline"
							href={`/people/${profile.handle}`}
						>
							{profile.displayName}
						</Link>
						<p className="truncate text-foreground/40 text-xs">
							@{profile.handle}
						</p>
					</div>
				</div>
				{profile.openToWork && (
					<span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-1 font-medium text-[10px] text-emerald-700 dark:text-emerald-300">
						<span className="size-1.5 rounded-full bg-emerald-500" />
						Open to work
					</span>
				)}
			</div>
			<p className="mt-4 line-clamp-1 font-medium text-sm">
				{profile.headline || "Independent software builder"}
			</p>
			{profile.location && (
				<p className="mt-1 flex items-center gap-1.5 text-foreground/45 text-xs">
					<MapPin className="size-3.5" />
					{profile.location}
				</p>
			)}
			<p className="mt-3 line-clamp-2 min-h-10 text-foreground/55 text-sm leading-relaxed">
				{profile.bio || "Building software and sharing the process."}
			</p>
			<div className="mt-4 flex flex-wrap gap-1.5">
				{profile.skills.slice(0, 4).map((skill) => (
					<span
						className="rounded-full border border-border/70 px-2.5 py-1 text-[10px] text-foreground/65"
						key={skill}
					>
						{skill}
					</span>
				))}
				{profile.skills.length === 0 && (
					<span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 px-2.5 py-1 text-[10px] text-foreground/50">
						<Sparkles className="size-3" />
						Software builder
					</span>
				)}
			</div>
			<div className="mt-5 flex items-center justify-between gap-3 border-border/60 border-t pt-4">
				<span className="text-foreground/45 text-xs">
					{profile.projectCount ?? 0}{" "}
					{profile.projectCount === 1 ? "project" : "projects"}
				</span>
				<Link
					className="inline-flex items-center gap-1 font-semibold text-xs hover:underline"
					href={`/people/${profile.handle}`}
				>
					View work <ArrowUpRight className="size-3.5" />
				</Link>
			</div>
		</article>
	);
}
