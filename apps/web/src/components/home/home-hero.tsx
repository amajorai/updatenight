"use client";

import {
	githubAvatarUrl,
	githubRepoFromImage,
} from "@updatenight/ui/components/entry-card-media";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";

export interface HeroShelf {
	count: number;
	href: string;
	label: string;
	sample?: DiscoveryEntry;
}

/** A small round picture for a shelf chip: the first entry's image or avatar. */
function chipThumb(entry: DiscoveryEntry | undefined): string | undefined {
	if (!entry) {
		return;
	}
	const src = entry.ogImage ?? entry.screenshots?.[0];
	const repo = githubRepoFromImage(src);
	if (repo) {
		return githubAvatarUrl(repo.owner, 48);
	}
	return src
		? `/_next/image?url=${encodeURIComponent(src)}&w=64&q=70`
		: undefined;
}

export function SubscribeField({ className }: { className?: string }) {
	const [state, setState] = useState<"idle" | "sending" | "done" | "error">(
		"idle"
	);

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const email = new FormData(event.currentTarget).get("email");
		if (typeof email !== "string") {
			return;
		}
		setState("sending");
		try {
			const response = await fetch(
				`${process.env.NEXT_PUBLIC_SERVER_URL}/api/waitlist`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ email, source: "directory" }),
				}
			);
			setState(response.ok ? "done" : "error");
		} catch {
			setState("error");
		}
	}

	if (state === "done") {
		return (
			<p className="mt-7 text-[15px] text-foreground/70" role="status">
				You're in. The next digest lands in your inbox.
			</p>
		);
	}

	return (
		<>
			<form
				className={cn(
					"mx-auto mt-7 flex h-12 w-full max-w-md items-center rounded-full bg-frame pr-1.5 pl-5 ring-1 ring-transparent transition focus-within:bg-background focus-within:ring-foreground/15",
					className
				)}
				onSubmit={onSubmit}
			>
				<label className="sr-only" htmlFor="hero-email">
					Email
				</label>
				<input
					autoComplete="email"
					className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-foreground/40"
					id="hero-email"
					name="email"
					placeholder="name@email.com"
					required
					type="email"
				/>
				<button
					className="h-9 shrink-0 rounded-full bg-foreground px-4 font-medium text-[14px] text-background transition-opacity hover:opacity-85 disabled:opacity-60"
					disabled={state === "sending"}
					type="submit"
				>
					{state === "sending" ? "Joining" : "Get the digest"}
				</button>
			</form>
			{state === "error" && (
				<p className="mt-2 text-destructive text-sm" role="alert">
					That didn't go through. Try again in a moment.
				</p>
			)}
		</>
	);
}

export function HomeHero({
	shelves,
	total,
}: {
	shelves: HeroShelf[];
	total: number;
}) {
	return (
		<section className="px-4 pt-10 pb-12 text-center sm:pt-16 sm:pb-16">
			<p className="inline-flex h-8 items-center gap-2 rounded-full border border-border px-3 text-[13px] text-foreground/65">
				<span aria-hidden="true" className="size-2 rounded-full accent-drift" />
				Sorted every night
				{total > 0 && (
					<>
						<span aria-hidden="true" className="text-foreground/25">
							/
						</span>
						{total.toLocaleString()} picks
					</>
				)}
			</p>
			<h1 className="mx-auto mt-6 max-w-4xl font-display font-normal text-[44px] text-foreground leading-[0.98] tracking-[-0.02em] sm:text-[76px]">
				The best AI tools, <br className="hidden sm:block" />
				<em className="text-foreground/55 italic">sorted every night.</em>
			</h1>
			<p className="mx-auto mt-5 max-w-md text-[15px] text-foreground/60 leading-relaxed sm:text-base">
				Tools, agent skills, MCP servers and components shared by the Update
				Night community. One short email a week with the best of them.
			</p>
			<SubscribeField />
			<nav
				aria-label="Browse the catalog"
				className="mx-auto mt-6 flex max-w-2xl flex-wrap justify-center gap-2"
			>
				{shelves.map((shelf) => {
					const thumb = chipThumb(shelf.sample);
					return (
						<Link
							className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-background pr-3.5 pl-1.5 text-[13.5px] text-foreground/70 transition-colors hover:border-foreground/20 hover:text-foreground"
							href={shelf.href}
							key={shelf.href}
						>
							{thumb ? (
								// biome-ignore lint/performance/noImgElement: 24px chip thumbnail
								<img
									alt=""
									className="size-6 rounded-full bg-frame object-cover"
									height={24}
									src={thumb}
									width={24}
								/>
							) : (
								<span className="w-2" />
							)}
							{shelf.label}
							{shelf.count > 0 && (
								<span className="text-foreground/35 tabular-nums">
									{shelf.count.toLocaleString()}
								</span>
							)}
						</Link>
					);
				})}
			</nav>
		</section>
	);
}
