"use client";

import type { BuildEventType } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { CalendarPlus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiPost } from "@/src/lib/api";
import { authClient } from "@/src/lib/auth-client";

interface EventPayload {
	description: string;
	endsAt: string;
	location: string;
	mode: "online" | "in-person";
	prize: string;
	registrationUrl?: string;
	startsAt: string;
	tags: string[];
	title: string;
	type: BuildEventType;
}

function eventType(value: string): BuildEventType {
	if (value === "hackathon" || value === "meetup") {
		return value;
	}
	return "challenge";
}

function formText(formData: FormData, name: string): string {
	return String(formData.get(name) ?? "").trim();
}

function readEventForm(
	formData: FormData,
	mode: "online" | "in-person"
): EventPayload | null {
	const startsAt = new Date(formText(formData, "startsAt"));
	const endsAt = new Date(formText(formData, "endsAt"));
	if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
		return null;
	}

	return {
		description: formText(formData, "description"),
		endsAt: endsAt.toISOString(),
		location: formText(formData, "location"),
		mode,
		prize: formText(formData, "prize"),
		registrationUrl: formText(formData, "registrationUrl") || undefined,
		startsAt: startsAt.toISOString(),
		tags: formText(formData, "tags")
			.split(",")
			.map((tag) => tag.trim())
			.filter(Boolean),
		title: formText(formData, "title"),
		type: eventType(formText(formData, "type")),
	};
}

export function EventComposer({
	initiallyOpen = false,
}: {
	initiallyOpen?: boolean;
}) {
	const router = useRouter();
	const { data: session } = authClient.useSession();
	const [mounted, setMounted] = useState(false);
	const [open, setOpen] = useState(initiallyOpen);
	const [mode, setMode] = useState<"online" | "in-person">("online");
	const [saving, setSaving] = useState(false);
	const authenticated = mounted && Boolean(session?.user);

	useEffect(() => {
		setMounted(true);
	}, []);

	async function submitEvent(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!authenticated) {
			router.push(`/login?redirect=${encodeURIComponent("/events")}`);
			return;
		}
		if (saving) {
			return;
		}

		const payload = readEventForm(new FormData(event.currentTarget), mode);
		if (!payload) {
			toast.error("Add a start and end time.");
			return;
		}

		setSaving(true);
		try {
			await apiPost("/api/community/events", payload);
			toast.success("Your event is listed");
			setOpen(false);
			router.refresh();
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "Could not list your event.";
			if (message.includes("409")) {
				toast.error("Create a public profile before hosting an event.");
				router.push("/portfolio");
				return;
			}
			toast.error(message);
		} finally {
			setSaving(false);
		}
	}

	return (
		<div>
			{authenticated ? (
				<Button
					onClick={() => setOpen((current) => !current)}
					size="sm"
					type="button"
				>
					<CalendarPlus className="size-3.5" />
					{open ? "Close form" : "Host a challenge"}
				</Button>
			) : (
				<Link
					className="inline-flex h-9 items-center justify-center gap-2 rounded-full bg-foreground px-4 font-semibold text-background text-xs hover:opacity-80"
					href="/login?redirect=%2Fevents"
				>
					<CalendarPlus className="size-3.5" />
					Sign in to host
				</Link>
			)}

			{open && authenticated && (
				<section className="mt-5 rounded-2xl border border-border/70 bg-card p-5 sm:p-6">
					<div className="flex items-start justify-between gap-4">
						<div>
							<p className="font-medium text-[10px] text-foreground/45 uppercase tracking-[0.13em]">
								Community calendar
							</p>
							<h2 className="mt-1 font-semibold text-lg">
								Host something worth building for
							</h2>
							<p className="mt-1 text-foreground/50 text-xs">
								Challenges, hackathons, and meetups are welcome.
							</p>
						</div>
						<Button
							aria-label="Close event form"
							className="-mt-1 -mr-1"
							onClick={() => setOpen(false)}
							size="icon-sm"
							variant="ghost"
						>
							<X className="size-4" />
						</Button>
					</div>
					<form className="mt-5 space-y-4" onSubmit={submitEvent}>
						<div className="grid gap-3 sm:grid-cols-2">
							<div>
								<label
									className="mb-1.5 block font-medium text-xs"
									htmlFor="event-title"
								>
									Event name
								</label>
								<Input
									id="event-title"
									maxLength={120}
									name="title"
									placeholder="Weekend app challenge"
									required
								/>
							</div>
							<div>
								<label
									className="mb-1.5 block font-medium text-xs"
									htmlFor="event-type"
								>
									Format
								</label>
								<NativeSelect className="w-full" id="event-type" name="type">
									<NativeSelectOption value="challenge">
										Build challenge
									</NativeSelectOption>
									<NativeSelectOption value="hackathon">
										Hackathon
									</NativeSelectOption>
									<NativeSelectOption value="meetup">
										Meetup or event
									</NativeSelectOption>
								</NativeSelect>
							</div>
							<div>
								<label
									className="mb-1.5 block font-medium text-xs"
									htmlFor="event-starts-at"
								>
									Starts
								</label>
								<Input
									id="event-starts-at"
									name="startsAt"
									required
									type="datetime-local"
								/>
							</div>
							<div>
								<label
									className="mb-1.5 block font-medium text-xs"
									htmlFor="event-ends-at"
								>
									Ends
								</label>
								<Input
									id="event-ends-at"
									name="endsAt"
									required
									type="datetime-local"
								/>
							</div>
							<div>
								<label
									className="mb-1.5 block font-medium text-xs"
									htmlFor="event-mode"
								>
									Where
								</label>
								<NativeSelect
									className="w-full"
									id="event-mode"
									onChange={(event) =>
										setMode(
											event.target.value === "in-person"
												? "in-person"
												: "online"
										)
									}
									value={mode}
								>
									<NativeSelectOption value="online">Online</NativeSelectOption>
									<NativeSelectOption value="in-person">
										In person
									</NativeSelectOption>
								</NativeSelect>
							</div>
							<div>
								<label
									className="mb-1.5 block font-medium text-xs"
									htmlFor="event-location"
								>
									{mode === "online"
										? "Location details (optional)"
										: "Location"}
								</label>
								<Input
									id="event-location"
									maxLength={120}
									name="location"
									placeholder={
										mode === "online"
											? "Timezone, platform, or room"
											: "City or venue"
									}
									required={mode === "in-person"}
								/>
							</div>
							<div>
								<label
									className="mb-1.5 block font-medium text-xs"
									htmlFor="event-prize"
								>
									Prize (optional)
								</label>
								<Input
									id="event-prize"
									maxLength={120}
									name="prize"
									placeholder="Swag, credits, or a cash prize"
								/>
							</div>
							<div>
								<label
									className="mb-1.5 block font-medium text-xs"
									htmlFor="event-link"
								>
									Registration link (optional)
								</label>
								<Input
									id="event-link"
									name="registrationUrl"
									placeholder="https://example.com"
									type="url"
								/>
							</div>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="event-description"
							>
								What will people do?
							</label>
							<Textarea
								className="min-h-24"
								id="event-description"
								maxLength={4000}
								name="description"
								placeholder="Explain the prompt, how to take part, and what participants should bring."
								required
							/>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="event-tags"
							>
								Topics
							</label>
							<Input
								id="event-tags"
								maxLength={260}
								name="tags"
								placeholder="AI, mobile, open source"
							/>
						</div>
						<div className="flex justify-end">
							<Button disabled={saving} size="sm" type="submit">
								<CalendarPlus className="size-3.5" />
								{saving ? "Publishing..." : "Publish event"}
							</Button>
						</div>
					</form>
				</section>
			)}
		</div>
	);
}
