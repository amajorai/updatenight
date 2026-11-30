"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import { EmptyState } from "@updatenight/ui/components/empty";
import { CalendarPlus, Pencil, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/src/components/page-header";
import {
	type AdminEventRow,
	createAdminEventAction,
	fetchAdminEventsAction,
	updateAdminEventAction,
} from "./actions";
import { EventEditor } from "./event-editor";
import {
	EMPTY_FORM,
	type EventFormValues,
	eventDateRange,
	eventInput,
	eventToForm,
} from "./events-helpers";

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
