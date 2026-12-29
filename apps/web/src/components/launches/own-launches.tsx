"use client";

import type { LaunchDayPlaces, OwnLaunch } from "@updatenight/types/launches";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { cancelLaunchAction, moveLaunchAction } from "@/app/launches/actions";
import { RULED } from "@/src/components/gallery/gallery-classes";
import { launchDayLabel, moveDays } from "./launch-days";

/** Where one launch stands, in words. */
function LaunchState({ launch, today }: { launch: OwnLaunch; today: string }) {
	if (launch.status === "unplaced") {
		return "Paid. Choose a new day for it.";
	}
	if (launch.status === "held") {
		return (
			<>
				{`${launchDayLabel(launch.day)}, kept for your payment until `}
				<LocalTime format="time" value={launch.holdExpiresAt} />
			</>
		);
	}
	if (launch.day === today) {
		return "Live today";
	}
	return launch.day > today
		? `Launches on ${launchDayLabel(launch.day)}`
		: `Launched on ${launchDayLabel(launch.day)}`;
}

function MoveDialog({
	days,
	launch,
	onClose,
}: {
	days: readonly LaunchDayPlaces[];
	launch: OwnLaunch | null;
	onClose: () => void;
}) {
	const [chosen, setChosen] = useState<string>();
	const [error, setError] = useState<string>();
	const [pending, startTransition] = useTransition();
	const open = launch ? moveDays(launch, days) : [];
	const day = open.find((places) => places.day === chosen)?.day ?? open[0]?.day;

	function close() {
		setChosen(undefined);
		setError(undefined);
		onClose();
	}

	function move() {
		if (!(launch && day)) {
			return;
		}
		setError(undefined);
		startTransition(async () => {
			const result = await moveLaunchAction(launch.id, day);
			if (result.ok) {
				toast.success(`Launch moved to ${launchDayLabel(day)}.`);
				close();
				return;
			}
			setError(result.error ?? "Could not move the launch.");
		});
	}

	return (
		<Credenza
			onOpenChange={(next: boolean) => {
				if (!next) {
					close();
				}
			}}
			open={launch !== null}
		>
			<CredenzaContent>
				<CredenzaHeader>
					<CredenzaTitle>Choose another day</CredenzaTitle>
					<CredenzaDescription>
						{launch?.status === "unplaced"
							? `${launch.projectTitle} is paid for and launches on the day you save.`
							: `${launch?.projectTitle ?? "Your launch"} keeps its current day until the new one is saved.`}
					</CredenzaDescription>
				</CredenzaHeader>
				{day ? (
					<NativeSelect
						aria-label="New launch day"
						className="w-full"
						disabled={pending}
						onChange={(event) => setChosen(event.target.value)}
						value={day}
					>
						{open.map((places) => (
							<NativeSelectOption key={places.day} value={places.day}>
								{launchDayLabel(places.day)}
							</NativeSelectOption>
						))}
					</NativeSelect>
				) : (
					<p className="text-[14px] text-foreground/60">
						No other day has a place left right now. A new day opens each night.
					</p>
				)}
				{error && (
					<p className="text-[13.5px] text-destructive" role="alert">
						{error}
					</p>
				)}
				<CredenzaFooter>
					<CredenzaClose render={<Button variant="outline" />}>
						Close
					</CredenzaClose>
					{day && (
						<Button disabled={pending} onClick={move}>
							Save day
						</Button>
					)}
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	);
}

/** The launches of the signed-in person, with what can still be done. */
export function OwnLaunches({
	days,
	launches,
	today,
}: {
	days: readonly LaunchDayPlaces[];
	launches: readonly OwnLaunch[];
	today: string;
}) {
	const [moving, setMoving] = useState<OwnLaunch | null>(null);
	const [pending, startTransition] = useTransition();
	const { confirm, dialog } = useConfirm();

	async function cancel(launch: OwnLaunch) {
		const wasPaid = launch.lane === "paid" && launch.status !== "held";
		const confirmed = await confirm({
			title: "Cancel this launch?",
			description: wasPaid
				? `${launch.projectTitle} loses its place. This does not refund your payment. You can move it to another day instead.`
				: `${launch.projectTitle} loses its place on ${launchDayLabel(launch.day)}. You can schedule it again.`,
			actionLabel: "Cancel launch",
			cancelLabel: "Keep it",
			destructive: true,
		});
		if (!confirmed) {
			return;
		}
		startTransition(async () => {
			const result = await cancelLaunchAction(launch.id, wasPaid);
			if (result.ok) {
				toast.success("Launch canceled.");
				return;
			}
			toast.error(result.error ?? "Could not cancel the launch.");
		});
	}

	return (
		<>
			<ul className={cn(RULED, "divide-y divide-border")}>
				{launches.map((launch) => (
					<li
						className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3.5 sm:px-5"
						key={launch.id}
					>
						<div className="min-w-0 flex-1 basis-48">
							<Link
								className="block truncate font-medium text-[15px] hover:underline"
								href={`/projects/${launch.projectId}`}
							>
								{launch.projectTitle}
							</Link>
							<p className="text-[13px] text-foreground/55">
								<LaunchState launch={launch} today={today} />
							</p>
						</div>
						<div className="flex shrink-0 items-center gap-1.5">
							{launch.checkoutUrl && (
								<a
									className={buttonVariants({ size: "sm" })}
									href={launch.checkoutUrl}
								>
									Pay now
								</a>
							)}
							{launch.canMove && (
								<Button
									disabled={pending}
									onClick={() => setMoving(launch)}
									size="sm"
									variant="secondary"
								>
									{launch.status === "unplaced" ? "Choose a day" : "Move"}
								</Button>
							)}
							{launch.canCancel && (
								<Button
									disabled={pending}
									onClick={() => cancel(launch)}
									size="sm"
									variant="ghost"
								>
									Cancel
								</Button>
							)}
						</div>
					</li>
				))}
			</ul>
			<MoveDialog days={days} launch={moving} onClose={() => setMoving(null)} />
			{dialog}
		</>
	);
}
