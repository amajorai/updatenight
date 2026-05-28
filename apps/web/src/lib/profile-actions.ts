"use server";

import { serverFetch } from "@/src/lib/server-api";

export async function updateProfileAction(data: {
	name: string;
	username: string;
}): Promise<void> {
	await serverFetch("/api/profile", {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ name: data.name }),
	});
}
