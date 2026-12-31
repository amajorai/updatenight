"use client";

import { AdminPageHeader as PageHeader } from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { EmptyState } from "@updatenight/ui/components/empty";
import { LocalTime, useTimeZone } from "@updatenight/ui/components/time-zone";
import { CalendarPlus, Pencil, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { listProblem } from "@/src/lib/form-values";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	type AdminEventPatch,
	type AdminEventRow,
	createAdminEventAction,
	fetchAdminEventsAction,
	updateAdminEventAction,
} from "./actions";
import { EventEditor } from "./event-editor";
import {
	EMPTY_FORM,
	type EventFormValues,
	eventChanges,
	eventInput,
	eventToForm,
	TOPICS,
} from "./events-helpers";

// The API may ask for a second step before it does these.
const guarded = guardActions({
	createAdminEventAction,
	fetchAdminEventsAction,
	updateAdminEventAction,
});

/** Saves an edit; a form nobody changed is saved without a request. */
async function sendEdit(id: string, changes: AdminEventPatch) {
	return Object.keys(changes).length > 0
		? await guarded.updateAdminEventAction(id, changes)
		: ({ ok: true } as const);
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
	const { zone } = useTimeZone();

	function closeEditor() {
		setCreateOpen(false);
		setEditingEvent(null);
		setError(null);
	}

	async function refreshEvents() {
		setEvents(await guarded.fetchAdminEventsAction());
	}

	async function submitEvent(values: EventFormValues, formZone: string) {
		setError(null);
		const data = eventInput(values, formZone);
		if (!data) {
			setError("Enter a valid start and end time.");
			return;
		}
		const wrongTopics = listProblem(data.tags, TOPICS);
		if (wrongTopics) {
			setError(wrongTopics);
			return;
		}
		setSaving(true);
		try {
			const result = editingEvent
				? await sendEdit(
						editingEvent.id,
						eventChanges(editingEvent, values, data, formZone)
					)
				: await guarded.createAdminEventAction(data);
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
		const result = await guarded.updateAdminEventAction(event.id, { status });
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

	const editorInitial = editingEvent
		? eventToForm(editingEvent, zone)
		: EMPTY_FORM;
	const editorOpen = createOpen || editingEvent !== null;

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-6">
			<PageHeader
				actions={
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
				}
				subtitle="Create and manage every challenge, hackathon, and meetup published by Update Night."
				title="Challenges"
			/>

			<div className="flex items-baseline justify-between gap-4 pt-2">
				<h2 className="font-medium text-[20px] tracking-[-0.015em]">
					All events
				</h2>
				<span className="text-[15px] text-foreground/60">
					{events.length} shown
				</span>
			</div>
			<div className="-mt-2 overflow-hidden rounded-2xl bg-foreground/[0.04] py-2">
				{events.length === 0 ? (
					<EmptyState
						className="border-0 bg-transparent"
						description="Create the first event and it will appear in public discovery."
						title="No challenges yet"
					/>
				) : (
					<div className="flex flex-col pb-2">
						{events.map((event) => (
							<div
								className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center"
								key={event.id}
							>
								<div className="min-w-0 flex-1">
									<div className="flex flex-wrap items-center gap-2">
										<h3 className="truncate font-medium text-[16px]">
											{event.title}
										</h3>
										<span className="rounded-full bg-foreground/5 px-2 py-0.5 text-foreground/60 text-xs capitalize">
											{event.type}
										</span>
										<span
											className={`rounded-full px-2 py-0.5 text-xs capitalize ${event.status === "published" ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-400" : "bg-foreground/5 text-foreground/60"}`}
										>
											{event.status}
										</span>
									</div>
									<p className="mt-1 text-[14px] text-muted-foreground">
										<LocalTime format="dateTime" value={event.startsAt} /> –{" "}
										<LocalTime
											format="dateTime"
											value={event.endsAt}
											zoneName="long"
										/>
									</p>
									<p className="mt-1 text-[14px] text-muted-foreground">
										{event.participantCount} joined · Organized by{" "}
										{event.organizerName}
									</p>
								</div>
								<div className="flex shrink-0 items-center gap-2">
									<Button
										aria-label={`Edit ${event.title}`}
										onClick={() => {
											setError(null);
											setEditingEvent(event);
										}}
										size="sm"
										variant="secondary"
									>
										<Pencil className="mr-1 size-3.5" />
										Edit
									</Button>
									<Button
										aria-label={`${event.status === "published" ? "Cancel" : "Restore"} ${event.title}`}
										disabled={busyEventId === event.id}
										onClick={() => toggleStatus(event)}
										size="sm"
										variant={
											event.status === "published" ? "ghost" : "secondary"
										}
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

			<Credenza
				onOpenChange={(open) => {
					if (!open) {
						closeEditor();
					}
				}}
				open={editorOpen}
			>
				<CredenzaContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
					<CredenzaHeader>
						<CredenzaTitle>
							{editingEvent ? "Edit event" : "Create a challenge or event"}
						</CredenzaTitle>
					</CredenzaHeader>
					{error && (
						<p
							className="rounded-md bg-destructive/10 px-3 py-2 text-destructive text-sm"
							role="alert"
						>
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
				</CredenzaContent>
			</Credenza>
		</div>
	);
}
