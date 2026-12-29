"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ImportStep } from "@/src/components/onboarding/import-step";
import { PickTile } from "@/src/components/onboarding/pick-tile";
import { StepActions } from "@/src/components/onboarding/step-actions";
import {
	STEP_LEAD,
	STEP_TITLE,
} from "@/src/components/onboarding/step-classes";
import { PAGE_TOP } from "@/src/components/page-shell";
import {
	IMPORT_STEP_COPY,
	type OnboardingImporter,
} from "@/src/lib/profile-import";
import {
	candidateKey,
	FOR_YOU_PATH,
	type OnboardingCandidate,
	type OnboardingStepId,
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

/** Calm 3x4 grid on desktop (2x6 on phones); server sends extra items for swaps. */
const GRID_TILES = 12;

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

/**
 * Minimal onboarding: three calm grids of tools, building blocks and news
 * sources. Tap to pick, Continue or Skip on every step, and the last one
 * opens For you with the picks in it. A member gets one more step after the
 * grids, to fill their profile; the picks are saved before it.
 */
export function OnboardingFlow({
	importer,
	pools,
}: {
	/** Null for a visitor, who has no profile to fill. */
	importer: OnboardingImporter | null;
	pools: OnboardingPool[];
}) {
	const router = useRouter();
	const library = useSelfLibrary();
	const [index, setIndex] = useState(0);
	const [fresh, setFresh] = useState<Set<string>>(new Set());
	const [leaving, setLeaving] = useState(false);
	const focusSlot = useRef<number | null>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	const grid = useRef<HTMLUListElement>(null);

	const isImport = index === pools.length;
	const current = pools[Math.min(index, pools.length - 1)];
	const isLastPool = index === pools.length - 1;
	const titles = [
		...pools.map(({ step }) => STEP_COPY[step].title),
		...(importer ? [IMPORT_STEP_COPY.title] : []),
	];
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
	const pool = current.items;
	const slots = useMemo(() => gridSlots(pool, dropped), [pool, dropped]);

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
	}

	function leave() {
		setLeaving(true);
		router.push(FOR_YOU_PATH);
	}

	function next() {
		if (isLastPool) {
			completeOnboarding();
			savePicks();
			if (!importer) {
				leave();
				return;
			}
		}
		setIndex(index + 1);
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

	return (
		<div
			className={cn("mx-auto w-full max-w-3xl px-4 sm:px-8", PAGE_TOP, "pb-10")}
		>
			<ol aria-label="Steps" className="flex items-center gap-1.5">
				{titles.map((title, at) => (
					<li
						aria-current={at === index ? "step" : undefined}
						className={cn(
							"h-1 w-6 rounded-full transition-colors duration-300",
							at <= index ? "bg-foreground" : "bg-frame-hover"
						)}
						key={title}
					>
						<span className="sr-only">
							Step {at + 1} of {titles.length}: {title}
							{at < index ? " (done)" : ""}
						</span>
					</li>
				))}
			</ol>

			{isImport && importer ? (
				<ImportStep
					heading={heading}
					importer={importer}
					leaving={leaving}
					onDone={leave}
				/>
			) : (
				<>
					<div className="un-arrive mt-6" key={current.step}>
						<h1 className={STEP_TITLE} ref={heading} tabIndex={-1}>
							{copy.title}
						</h1>
						{copy.lead && <p className={STEP_LEAD}>{copy.lead}</p>}

						<ul
							aria-label={copy.title}
							className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 md:grid-cols-4"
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

					<StepActions
						count={library.picks.length}
						disabled={leaving}
						last={isLastPool && !importer}
						onContinue={onContinue}
						onSkip={onSkip}
					/>
				</>
			)}
		</div>
	);
}
