"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { CalendarPlus, Pencil, RotateCcw, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/src/components/page-header";
import {
	type AdminEventInput,
	type AdminEventRow,
	type AdminEventType,
	createAdminEventAction,
	fetchAdminEventsAction,
	updateAdminEventAction,
} from "./actions";

interface EventFormValues {
	description: string;
	endsAt: string;
	location: string;
	mode: "online" | "in-person";
	prize: string;
	registrationUrl: string;
	startsAt: string;
	tags: string;
	title: string;
	type: AdminEventType;
}

const EMPTY_FORM: EventFormValues = {
	description: "",
	endsAt: "",
	location: "",
	mode: "online",
	prize: "",
	registrationUrl: "",
	startsAt: "",
	tags: "",
	title: "",
	type: "challenge",
};

function localDateTime(value: string): string {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		return "";
	}
	const localDate = new Date(
		date.getTime() - date.getTimezoneOffset() * 60_000
	);
	return localDate.toISOString().slice(0, 16);
}

function eventToForm(event: AdminEventRow): EventFormValues {
	return {
		description: event.description,
		endsAt: localDateTime(event.endsAt),
		location: event.location,
		mode: event.mode,
		prize: event.prize,
		registrationUrl: event.registrationUrl ?? "",
		startsAt: localDateTime(event.startsAt),
		tags: event.tags.join(", "),
		title: event.title,
		type: event.type,
	};
}

function eventInput(values: EventFormValues): AdminEventInput {
	return {
		description: values.description,
		endsAt: new Date(values.endsAt).toISOString(),
		location: values.location,
		mode: values.mode,
		prize: values.prize,
		...(values.registrationUrl.trim()
			? { registrationUrl: values.registrationUrl.trim() }
			: {}),
		startsAt: new Date(values.startsAt).toISOString(),
		tags: values.tags
			.split(",")
			.map((tag) => tag.trim())
			.filter(Boolean),
		title: values.title,
		type: values.type,
	};
}

function eventDateRange(event: AdminEventRow): string {
	const start = new Date(event.startsAt)
		.toISOString()
		.replace("T", " ")
		.slice(0, 16);
	const end = new Date(event.endsAt)
		.toISOString()
		.replace("T", " ")
		.slice(0, 16);
	return `${start} – ${end} UTC`;
}

interface EventEditorProps {
	initial: EventFormValues;
	onCancel: () => void;
	onSubmit: (values: EventFormValues) => Promise<void>;
	saving: boolean;
	submitLabel: string;
}

function EventEditor({
	initial,
	onCancel,
	onSubmit,
	saving,
	submitLabel,
}: EventEditorProps) {
	const [values, setValues] = useState(initial);

	function set<K extends keyof EventFormValues>(
		key: K,
		value: EventFormValues[K]
	) {
		setValues((current) => ({ ...current, [key]: value }));
	}

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		await onSubmit(values);
	}

	return (
		<form className="space-y-4" onSubmit={handleSubmit}>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="event-title"
					>
						Title
					</label>
					<Input
						autoFocus
						id="event-title"
						maxLength={120}
						onChange={(event) => set("title", event.target.value)}
						required
						value={values.title}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-muted-foreground text-xs" htmlFor="event-type">
						Type
					</label>
					<NativeSelect
						className="w-full"
						id="event-type"
						onChange={(event) =>
							set("type", event.target.value as AdminEventType)
						}
						value={values.type}
					>
						<NativeSelectOption value="challenge">
							Build challenge
						</NativeSelectOption>
						<NativeSelectOption value="hackathon">Hackathon</NativeSelectOption>
						<NativeSelectOption value="meetup">Meetup</NativeSelectOption>
					</NativeSelect>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label
					className="text-muted-foreground text-xs"
					htmlFor="event-description"
				>
					Description
				</label>
				<Textarea
					id="event-description"
					maxLength={4000}
					onChange={(event) => set("description", event.target.value)}
					required
					rows={4}
					value={values.description}
				/>
			</div>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="event-starts"
					>
						Starts
					</label>
					<Input
						id="event-starts"
						onChange={(event) => set("startsAt", event.target.value)}
						required
						type="datetime-local"
						value={values.startsAt}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-muted-foreground text-xs" htmlFor="event-ends">
						Ends
					</label>
					<Input
						id="event-ends"
						onChange={(event) => set("endsAt", event.target.value)}
						required
						type="datetime-local"
						value={values.endsAt}
					/>
				</div>
			</div>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label className="text-muted-foreground text-xs" htmlFor="event-mode">
						Format
					</label>
					<NativeSelect
						className="w-full"
						id="event-mode"
						onChange={(event) =>
							set("mode", event.target.value as EventFormValues["mode"])
						}
						value={values.mode}
					>
						<NativeSelectOption value="online">Online</NativeSelectOption>
						<NativeSelectOption value="in-person">In person</NativeSelectOption>
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="event-location"
					>
						Location or platform
					</label>
					<Input
						id="event-location"
						maxLength={120}
						onChange={(event) => set("location", event.target.value)}
						required={values.mode === "in-person"}
						value={values.location}
					/>
				</div>
			</div>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="event-prize"
					>
						Prize (optional)
					</label>
					<Input
						id="event-prize"
						maxLength={120}
						onChange={(event) => set("prize", event.target.value)}
						value={values.prize}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="event-registration"
					>
						Registration URL (optional)
					</label>
					<Input
						id="event-registration"
						onChange={(event) => set("registrationUrl", event.target.value)}
						type="url"
						value={values.registrationUrl}
					/>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label className="text-muted-foreground text-xs" htmlFor="event-tags">
					Topics <span className="text-foreground/30">(comma-separated)</span>
				</label>
				<Input
					id="event-tags"
					onChange={(event) => set("tags", event.target.value)}
					placeholder="AI, mobile, open source"
					value={values.tags}
				/>
			</div>
			<div className="flex justify-end gap-2 pt-2">
				<Button onClick={onCancel} type="button" variant="outline">
					Cancel
				</Button>
				<Button disabled={saving} type="submit">
					{saving ? "Saving…" : submitLabel}
				</Button>
			</div>
		</form>
	);
}

export function AdminEventsClient({
	initialEvents,
}: {
	initialEvents: AdminEventRow[];
}) {
	const [events, setEvents] = useState(initialEvents);
	const [editingEvent, setEditingEvent] = useState<AdminEventRow | null>(null);
	const [createOpen, setCreateOpen] = useState(false);
	const [saving, setSaving] = useState(false);
	const [busyEventId, setBusyEventId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	function closeEditor() {
		setCreateOpen(false);
		setEditingEvent(null);
		setError(null);
	}

	async function refreshEvents() {
		setEvents(await fetchAdminEventsAction());
	}

	async function submitEvent(values: EventFormValues) {
		setSaving(true);
		setError(null);
		try {
			const data = eventInput(values);
			const result = editingEvent
				? await updateAdminEventAction(editingEvent.id, {
						...data,
						registrationUrl: values.registrationUrl.trim() || "",
					})
				: await createAdminEventAction(data);
			if (!result.ok) {
				setError(result.error ?? "Could not save the event.");
				return;
			}
			await refreshEvents();
			closeEditor();
			toast.success(editingEvent ? "Event updated" : "Event published");
		} finally {
			setSaving(false);
		}
	}

	async function toggleStatus(event: AdminEventRow) {
		setBusyEventId(event.id);
		const status = event.status === "published" ? "cancelled" : "published";
		const result = await updateAdminEventAction(event.id, { status });
		if (!result.ok) {
			toast.error(result.error ?? "Could not update event");
			setBusyEventId(null);
			return;
		}
		setEvents((current) =>
			current.map((item) => (item.id === event.id ? { ...item, status } : item))
		);
		toast.success(
			status === "published" ? "Event restored" : "Event cancelled"
		);
		setBusyEventId(null);
	}

	const editorInitial = editingEvent ? eventToForm(editingEvent) : EMPTY_FORM;
	const editorOpen = createOpen || editingEvent !== null;

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<PageHeader title="Challenges" />
					<p className="mt-1 text-muted-foreground text-sm">
						Create and manage every challenge, hackathon, and meetup published
						by Update Night.
					</p>
				</div>
				<Button
					onClick={() => {
						setError(null);
						setCreateOpen(true);
					}}
					size="sm"
				>
					<CalendarPlus className="mr-1 size-4" />
					New challenge
				</Button>
			</div>

			<div className="overflow-hidden rounded-xl border border-foreground/10">
				<div className="flex items-center justify-between border-foreground/10 border-b px-4 py-3">
					<h2 className="font-medium text-sm">All events</h2>
					<span className="text-muted-foreground text-xs">
						{events.length} shown
					</span>
				</div>
				{events.length === 0 ? (
					<EmptyState
						className="border-0"
						description="Create the first event and it will appear in public discovery."
						title="No challenges yet"
					/>
				) : (
					<div className="divide-y divide-foreground/10">
						{events.map((event) => (
							<div
								className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center"
								key={event.id}
							>
								<div className="min-w-0 flex-1">
									<div className="flex flex-wrap items-center gap-2">
										<h3 className="truncate font-medium text-sm">
											{event.title}
										</h3>
										<span className="rounded-full bg-foreground/5 px-2 py-0.5 text-[10px] text-foreground/60 capitalize">
											{event.type}
										</span>
										<span
											className={`rounded-full px-2 py-0.5 text-[10px] capitalize ${event.status === "published" ? "bg-emerald-500/10 text-emerald-600" : "bg-foreground/5 text-foreground/50"}`}
										>
											{event.status}
										</span>
									</div>
									<p className="mt-1 text-muted-foreground text-xs">
										{eventDateRange(event)}
									</p>
									<p className="mt-1 text-muted-foreground text-xs">
										{event.participantCount} joined · Organized by{" "}
										{event.organizerName}
									</p>
								</div>
								<div className="flex shrink-0 items-center gap-2">
									<Button
										onClick={() => {
											setError(null);
											setEditingEvent(event);
										}}
										size="sm"
										variant="outline"
									>
										<Pencil className="mr-1 size-3.5" />
										Edit
									</Button>
									<Button
										disabled={busyEventId === event.id}
										onClick={() => toggleStatus(event)}
										size="sm"
										variant={event.status === "published" ? "ghost" : "outline"}
									>
										{event.status === "published" ? (
											<X className="mr-1 size-3.5" />
										) : (
											<RotateCcw className="mr-1 size-3.5" />
										)}
										{event.status === "published" ? "Cancel" : "Restore"}
									</Button>
								</div>
							</div>
						))}
					</div>
				)}
			</div>

			<Dialog
				onOpenChange={(open) => {
					if (!open) {
						closeEditor();
					}
				}}
				open={editorOpen}
			>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>
							{editingEvent ? "Edit event" : "Create a challenge or event"}
						</DialogTitle>
					</DialogHeader>
					{error && (
						<p className="rounded-md bg-destructive/10 px-3 py-2 text-destructive text-sm">
							{error}
						</p>
					)}
					<EventEditor
						initial={editorInitial}
						onCancel={closeEditor}
						onSubmit={submitEvent}
						saving={saving}
						submitLabel={editingEvent ? "Save changes" : "Publish event"}
					/>
				</DialogContent>
			</Dialog>
		</div>
	);
}
