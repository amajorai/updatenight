"use server";

import {
	type ActionResult,
	fetchListOrEmpty,
	runActionWith,
	sendJson,
} from "@/src/lib/server-action";

export type AdminEventType = "challenge" | "hackathon" | "meetup";
export type AdminEventStatus = "published" | "cancelled";

export interface AdminEventRow {
	description: string;
	endsAt: string;
	id: string;
	location: string;
	mode: "online" | "in-person";
	organizerHandle: string;
	organizerName: string;
	participantCount: number;
	prize: string;
	registrationUrl?: string;
	startsAt: string;
	status: AdminEventStatus;
	tags: string[];
	title: string;
	type: AdminEventType;
}

export interface AdminEventInput {
	description: string;
	endsAt: string;
	location: string;
	mode: "online" | "in-person";
	prize: string;
	registrationUrl?: string;
	startsAt: string;
	tags: string[];
	title: string;
	type: AdminEventType;
}

export type AdminEventPatch = Partial<AdminEventInput> & {
	registrationUrl?: string | "";
	status?: AdminEventStatus;
};

export async function fetchAdminEventsAction(): Promise<AdminEventRow[]> {
	return await fetchListOrEmpty<AdminEventRow>("/api/admin/events");
}

export async function createAdminEventAction(
	data: AdminEventInput
): Promise<ActionResult & { id?: string }> {
	return await runActionWith("Failed to create event.", async () => {
		const event = await sendJson<{ id: string }>(
			"/api/admin/events",
			"POST",
			data
		);
		return { id: event.id };
	});
}

export async function updateAdminEventAction(
	id: string,
	data: AdminEventPatch
): Promise<ActionResult & { event?: AdminEventRow }> {
	return await runActionWith("Failed to update event.", async () => ({
		event: await sendJson<AdminEventRow>(
			`/api/admin/events/${id}`,
			"PATCH",
			data
		),
	}));
}
