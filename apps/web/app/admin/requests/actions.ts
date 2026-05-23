"use server";

import { getSession } from "@updatenight/auth";
import { headers } from "next/headers";

async function requireAdmin() {
	const requestHeaders = await headers();
	const session = await getSession(
		new Request("http://localhost", { headers: requestHeaders })
	);
	const role = (session?.user as { role?: string })?.role ?? "user";
	if (role !== "admin" && role !== "editor") {
		throw new Error("Forbidden");
	}
}

export async function markToolRequestReviewedAction(id: string): Promise<void> {
	await requireAdmin();
	const { connectMongo, ToolRequest } = await import("@updatenight/db");
	await connectMongo();
	await ToolRequest.findByIdAndUpdate(id, { status: "reviewed" });
}
