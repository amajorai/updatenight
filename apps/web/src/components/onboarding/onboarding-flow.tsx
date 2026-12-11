"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { PickLogo, PickTile } from "@/src/components/onboarding/pick-tile";
import { PAGE_FRAME } from "@/src/components/page-shell";
import { apiGet } from "@/src/lib/api";
import {
	candidateKey,
	FOR_YOU_PATH,
	type OnboardingCandidate,
	type OnboardingStepId,
	SELF_LIBRARY_API,
	STEP_COPY,
} from "@/src/lib/self-library";
import {
	completeOnboarding,
	dropCandidate,
	markStepDone,
	markStepSkipped,
	savePicks,
	togglePick,
	useSelfLibrary,
} from "@/src/lib/self-library-store";

/** A step of the onboarding with the candidates the server found for it. */
export interface OnboardingPool {
	items: OnboardingCandidate[];
	step: OnboardingStepId;
}

/** Tiles a step shows at once. Kept in step with STEP_TILES on the server. */
const GRID_TILES = 18;

/** How many picked logos the bar shows before "+N". */
const STACK = 4;

/**
 * The tiles of a step: the first ones of the pool, each removed tile replaced
 * in its own place by the next one that waits, so nothing jumps around.
 */
function gridSlots(
	pool: OnboardingCandidate[],
	dropped: Set<string>
): OnboardingCandidate[] {
	const first = pool.slice(0, GRID_TILES);
	const waiting = pool
		.slice(GRID_TILES)
		.filter((item) => !dropped.has(candidateKey(item)));
	const slots: OnboardingCandidate[] = [];
	for (const item of first) {
		if (!dropped.has(candidateKey(item))) {
			slots.push(item);
			continue;
		}
		const next = waiting.shift();
		if (next) {
			slots.push(next);
		}
	}
	return slots;
}

function countLabel(count: number): string {
	if (count === 0) {
		return "No picks yet";
	}
	return count === 1 ? "1 pick" : `${count} picks`;
}

/**
 * The onboarding: up to three short grids of real tools, things to build
 * with and news sources. Tap to love, the cross to swap a tile, Continue or
 * Skip on every step, and the last one opens For you with the picks in it.
 */
export function OnboardingFlow({ pools }: { pools: OnboardingPool[] }) {
	const router = useRouter();
	const library = useSelfLibrary();
	const [index, setIndex] = useState(0);
	const [extra, setExtra] = useState<Record<string, OnboardingCandidate[]>>({});
	const [fresh, setFresh] = useState<Set<string>>(new Set());
	const [leaving, setLeaving] = useState(false);
	const asked = useRef<Set<string>>(new Set());
	const focusSlot = useRef<number | null>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	const grid = useRef<HTMLUListElement>(null);

	const current = pools[index];
	const last = index === pools.length - 1;
	const copy = STEP_COPY[current.step];

	// A logo that does not load takes its tile out, as a removed one would,
	// without counting against the entry on the account.
	const [broken, setBroken] = useState<Set<string>>(new Set());
	const dropped = useMemo(
		() => new Set([...library.dropped, ...broken]),
		[library.dropped, broken]
	);
	const picked = useMemo(
		() => new Set(library.picks.map(candidateKey)),
		[library.picks]
	);
	const pool = useMemo(
		() => [...current.items, ...(extra[current.step] ?? [])],
		[current, extra]
	);
	const slots = useMemo(() => gridSlots(pool, dropped), [pool, dropped]);
	const waiting = Math.max(
		0,
		pool.filter((item) => !dropped.has(candidateKey(item))).length -
			slots.length
	);

	// After a swap the focus goes to the tile that came in, in the same place.
	useEffect(() => {
		const slot = focusSlot.current;
		if (slot === null || !grid.current) {
			return;
		}
		focusSlot.current = null;
		const tiles =
			grid.current.querySelectorAll<HTMLElement>("[data-pick-toggle]");
		const target = tiles[Math.min(slot, tiles.length - 1)];
		(target ?? heading.current)?.focus();
	});

	/** Asks the API for more of this step when the waiting ones run out. */
	function askForMore(step: OnboardingStepId) {
		if (asked.current.has(step)) {
			return;
		}
		asked.current.add(step);
		const exclude = pool.map((item) => item.id).join(",");
		apiGet<{ items: OnboardingCandidate[] }>(
			`${SELF_LIBRARY_API.candidates}?step=${step}&limit=24&exclude=${encodeURIComponent(exclude)}`
		)
			.then((answer) => {
				const known = new Set(pool.map(candidateKey));
				const more = (answer.items ?? []).filter(
					(item) => item.logo && !known.has(candidateKey(item))
				);
				if (more.length > 0) {
					setExtra((prev) => ({
						...prev,
						[step]: [...(prev[step] ?? []), ...more],
					}));
				}
			})
			.catch(() => {
				// Not on the API yet: the grid gets one tile shorter instead.
			});
	}

	function remove(candidate: OnboardingCandidate, slot: number) {
		const incoming = pool
			.slice(GRID_TILES)
			.find(
				(item) =>
					!(
						dropped.has(candidateKey(item)) ||
						slots.some((shown) => candidateKey(shown) === candidateKey(item))
					)
			);
		if (incoming) {
			setFresh((prev) => new Set(prev).add(candidateKey(incoming)));
		}
		focusSlot.current = slot;
		dropCandidate(candidate);
		if (waiting <= 2) {
			askForMore(current.step);
		}
	}

	function finish() {
		setLeaving(true);
		completeOnboarding();
		savePicks();
		router.push(FOR_YOU_PATH);
	}

	function next() {
		if (last) {
			finish();
			return;
		}
		setIndex(index + 1);
		// The next step starts at the top with its question read out.
		window.requestAnimationFrame(() => {
			window.scrollTo({ top: 0 });
			heading.current?.focus();
		});
	}

	function onContinue() {
		markStepDone(current.step);
		savePicks();
		next();
	}

	function onSkip() {
		markStepSkipped(current.step);
		next();
	}

	function notNow() {
		for (const rest of pools.slice(index)) {
			markStepSkipped(rest.step);
		}
		finish();
	}

	const count = library.picks.length;
	const stack = library.picks.slice(-STACK).reverse();

	return (
		<div className={cn(PAGE_FRAME, "pt-5 pb-8 sm:pt-8")}>
			<div className="flex items-center gap-4">
				<ol aria-label="Steps" className="flex flex-1 items-center gap-1.5">
					{pools.map((each, at) => (
						<li
							aria-current={at === index ? "step" : undefined}
							className={cn(
								"h-1.5 max-w-24 flex-1 rounded-full transition-colors duration-300",
								at <= index ? "bg-foreground" : "bg-frame-hover"
							)}
							key={each.step}
						>
							<span className="sr-only">
								{STEP_COPY[each.step].title}
								{at < index ? " (done)" : ""}
							</span>
						</li>
					))}
				</ol>
				<p className="shrink-0 text-[13px] text-foreground/50 tabular-nums">
					Step {index + 1} of {pools.length}
				</p>
				<button
					className="h-9 shrink-0 cursor-pointer rounded-full px-3 text-[13.5px] text-foreground/60 outline-none transition-colors hover:bg-frame hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
					disabled={leaving}
					onClick={notNow}
					type="button"
				>
					Not now
				</button>
			</div>

			<div className="un-arrive mt-8 sm:mt-10" key={current.step}>
				<h1
					className="max-w-[20ch] font-medium text-[30px] text-foreground leading-[1.04] tracking-[-0.035em] outline-none sm:text-[40px]"
					ref={heading}
					tabIndex={-1}
				>
					{copy.title}
				</h1>
				<p className="mt-3 max-w-[34rem] text-[15px] text-foreground/60 leading-relaxed sm:text-[16px]">
					{copy.lead}
				</p>

				<ul
					aria-label={copy.title}
					className="mt-7 grid grid-cols-2 gap-2 sm:mt-8 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 lg:grid-cols-6 min-[360px]:grid-cols-3"
					ref={grid}
				>
					{slots.map((candidate, slot) => {
						const key = candidateKey(candidate);
						return (
							<PickTile
								candidate={candidate}
								fresh={fresh.has(key)}
								key={key}
								onBroken={() =>
									setBroken((prev) =>
										prev.has(key) ? prev : new Set(prev).add(key)
									)
								}
								onRemove={() => remove(candidate, slot)}
								onToggle={() => togglePick(candidate)}
								picked={picked.has(key)}
								slot={slot}
							/>
						);
					})}
				</ul>
			</div>

			<div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-20 mt-6 lg:bottom-6">
				<div
					className={cn(
						"flex items-center gap-2 rounded-full bg-frame p-1.5 pl-4 shadow-[0_18px_40px_-18px_rgb(0_0_0/0.35)] sm:gap-3",
						stack.length > 0 && "sm:pl-2"
					)}
				>
					{stack.length > 0 && (
						<span aria-hidden="true" className="hidden shrink-0 sm:flex">
							{stack.map((pick, at) => (
								<PickLogo
									candidate={pick}
									className={cn(
										"size-8 rounded-full ring-2 ring-frame dark:ring-frame",
										at > 0 && "-ml-2"
									)}
									key={candidateKey(pick)}
								/>
							))}
						</span>
					)}
					<p
						aria-live="polite"
						className={cn(
							"min-w-0 flex-1 truncate text-[14px] tabular-nums",
							count > 0 ? "font-medium text-foreground" : "text-foreground/55"
						)}
					>
						{countLabel(count)}
					</p>
					<button
						className={cn(
							SECONDARY_ACTION,
							"cursor-pointer bg-transparent px-3.5 sm:px-4"
						)}
						disabled={leaving}
						onClick={onSkip}
						type="button"
					>
						Skip
					</button>
					<button
						className={cn(PRIMARY_ACTION, "cursor-pointer px-4 sm:px-5")}
						disabled={leaving}
						onClick={onContinue}
						type="button"
					>
						{last ? "Show my feed" : "Continue"}
						<ArrowRight
							aria-hidden="true"
							className="hidden size-4 min-[400px]:block"
						/>
					</button>
				</div>
			</div>
		</div>
	);
}
