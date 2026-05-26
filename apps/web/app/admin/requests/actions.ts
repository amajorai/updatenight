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

export async function bulkMarkReviewedAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await requireAdmin();
		const { connectMongo, ToolRequest } = await import("@updatenight/db");
		await connectMongo();
		await ToolRequest.updateMany(
			{ _id: { $in: ids } },
			{ $set: { status: "reviewed" } }
		);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk update failed",
		};
	}
}

export async function bulkDeleteRequestsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await requireAdmin();
		const { connectMongo, ToolRequest } = await import("@updatenight/db");
		await connectMongo();
		await ToolRequest.deleteMany({ _id: { $in: ids } });
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk delete failed",
		};
	}
}
