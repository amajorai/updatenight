/** What the admin routes for campaigns, deals and merchant contacts share. */
import type { Context } from "hono";
import type { AppEnv } from "../types.ts";

const DUPLICATE_KEY = 11_000;
export const OBJECT_ID = /^[a-fA-F0-9]{24}$/;
export const ADMIN_PAGE_MAX = 200;

export type Row = Record<string, unknown> & { _id: unknown };

export function withStringIds(row: Row): Row {
	const out: Row = { ...row, _id: String(row._id) };
	for (const field of ["campaignId", "entryId", "sponsorshipId"]) {
		if (row[field] !== undefined && row[field] !== null) {
			out[field] = String(row[field]);
		}
	}
	return out;
}

export function isDuplicateKey(error: unknown): boolean {
	return (error as { code?: number } | null)?.code === DUPLICATE_KEY;
}

/** A DealInputError from the db package becomes a 400 naming the field. */
export async function inputError(c: Context<AppEnv>, error: unknown) {
	const { DealInputError } = await import("@updatenight/db");
	if (error instanceof DealInputError) {
		return c.json({ error: error.message, field: error.field }, 400);
	}
	throw error;
}

/** Escapes a text so a regex matches it literally. */
export function literal(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
