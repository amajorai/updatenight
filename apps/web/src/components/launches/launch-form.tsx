"use client";

import {
	LAUNCH_HOLD_MINUTES,
	type LaunchDayPlaces,
	launchDayStart,
} from "@updatenight/types/launches";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { type FormEvent, useState, useTransition } from "react";
import { toast } from "sonner";
import {
	payForLaunchAction,
	scheduleLaunchAction,
} from "@/app/launches/actions";
import {
	PANEL,
	PANEL_ACTION_SOLID,
} from "@/src/components/gallery/gallery-classes";
import { dayOptionLabel, laneOf, launchDayLabel, openDay } from "./launch-days";

const LABEL = "mb-1.5 block font-medium text-[13.5px] text-foreground";

/** Chooses a project and a day; a full day offers a paid place when sold. */
export function LaunchForm({
	days,
	initialProjectId,
	paid,
	projects,
}: {
	days: readonly LaunchDayPlaces[];
	initialProjectId?: string;
	paid: boolean;
	projects: readonly { id: string; title: string }[];
}) {
	const [chosenProject, setProjectId] = useState(initialProjectId);
	const [chosenDay, setDay] = useState<string>();
	const [error, setError] = useState<string>();
	const [pending, startTransition] = useTransition();

	// The lists change after each launch, so a choice counts only while it is
	// still in them.
	const projectId =
		projects.find((project) => project.id === chosenProject)?.id ??
		projects[0]?.id;
	const places = openDay(days, chosenDay, paid);
	const lane = places ? laneOf(places, paid) : null;

	if (!(projectId && places && lane)) {
		return (
			<p className={`${PANEL} text-[14px] text-foreground/60`}>
				Every open day is full. A new day opens each night.
			</p>
		);
	}

	const { day } = places;
	// The day filled up while the form was open: say which one, and which day the
	// next press takes.
	const problem =
		error && chosenDay && chosenDay !== day
			? `${launchDayLabel(chosenDay)} is full now. ${launchDayLabel(day)} is chosen instead.`
			: error;

	function submit(event: FormEvent) {
		event.preventDefault();
		if (!projectId) {
			return;
		}
		setError(undefined);
		setDay(day);
		startTransition(async () => {
			if (lane === "paid") {
				const result = await payForLaunchAction(projectId, day);
				if (result.url) {
					window.location.assign(result.url);
					return;
				}
				setError(result.error ?? "The checkout could not start.");
				return;
			}
			const result = await scheduleLaunchAction(projectId, day);
			if (result.ok) {
				toast.success(`Launch scheduled for ${launchDayLabel(day)}.`);
				return;
			}
			setError(result.error ?? "Could not schedule the launch.");
		});
	}

	return (
		<form className={`${PANEL} space-y-4`} onSubmit={submit}>
			<div>
				<label className={LABEL} htmlFor="launch-project">
					Project
				</label>
				<NativeSelect
					className="w-full"
					disabled={pending}
					id="launch-project"
					onChange={(event) => setProjectId(event.target.value)}
					value={projectId}
				>
					{projects.map((project) => (
						<NativeSelectOption key={project.id} value={project.id}>
							{project.title}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</div>
			<div>
				<label className={LABEL} htmlFor="launch-day">
					Launch day
				</label>
				<NativeSelect
					aria-describedby="launch-day-note"
					className="w-full"
					disabled={pending}
					id="launch-day"
					onChange={(event) => {
						setDay(event.target.value);
						setError(undefined);
					}}
					value={day}
				>
					{days.map((item) => (
						<NativeSelectOption
							disabled={!laneOf(item, paid)}
							key={item.day}
							value={item.day}
						>
							{dayOptionLabel(item, paid)}
						</NativeSelectOption>
					))}
				</NativeSelect>
				<p
					className="mt-2 text-[13px] text-foreground/60 leading-relaxed"
					id="launch-day-note"
				>
					{"A launch day runs for 24 hours. This one starts on "}
					<LocalTime
						format="dateTime"
						value={launchDayStart(day)}
						zoneName="short"
					/>
					.
				</p>
			</div>
			{lane === "paid" && (
				<p className="text-[13.5px] text-foreground/70 leading-relaxed">
					The free places of this day are taken. A paid place is kept for you
					for {LAUNCH_HOLD_MINUTES} minutes while you pay. You see the price
					before you pay.
				</p>
			)}
			{problem && (
				<p className="text-[13.5px] text-destructive" role="alert">
					{problem}
				</p>
			)}
			<button
				className={`${PANEL_ACTION_SOLID} w-full sm:w-auto`}
				disabled={pending}
				type="submit"
			>
				{lane === "paid" ? "Continue to payment" : "Schedule launch"}
			</button>
		</form>
	);
}
