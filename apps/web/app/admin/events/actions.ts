"use server";

import { serverFetch } from "@/src/lib/server-api";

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
	try {
		return await serverFetch<AdminEventRow[]>("/api/admin/events");
	} catch {
		return [];
	}
}

export async function createAdminEventAction(
	data: AdminEventInput
): Promise<{ error?: string; id?: string; ok: boolean }> {
	try {
		const event = await serverFetch<{ id: string }>("/api/admin/events", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data),
		});
		return { id: event.id, ok: true };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "Failed to create event.",
		};
	}
}

export async function updateAdminEventAction(
	id: string,
	data: AdminEventPatch
): Promise<{ error?: string; event?: AdminEventRow; ok: boolean }> {
	try {
		const event = await serverFetch<AdminEventRow>(`/api/admin/events/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data),
		});
		return { event, ok: true };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "Failed to update event.",
		};
	}
}
