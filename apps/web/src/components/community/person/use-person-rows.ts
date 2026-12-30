"use client";

import { useState } from "react";
import { toast } from "sonner";
import { apiGet } from "@/src/lib/api";
import { problemText } from "@/src/lib/api-error";
import {
	allRows,
	firstRows,
	type OlderRows,
	olderRowsPath,
	type PersonList,
	type PersonRow,
	rowsCursor,
	withFirstRows,
	withOlderRows,
} from "./person-rows";

/**
 * One list of a person's page: the rows it came with and the ones "Show
 * more" adds. `end` is for the button under the list. A read that fails says
 * so and leaves the button there to try again.
 */
export function usePersonRows<T extends PersonRow>({
	first,
	handle,
	list,
	total,
}: {
	first: T[];
	handle: string;
	list: PersonList;
	/** How many rows the list has in all. */
	total: number;
}) {
	const [rows, setRows] = useState(() => firstRows(first, total));
	const [loading, setLoading] = useState(false);
	// The page was read again, after a change or a visit elsewhere.
	if (rows.first !== first) {
		setRows(withFirstRows(rows, first, total));
	}

	async function onMore() {
		const cursor = rowsCursor(rows);
		setLoading(true);
		try {
			const page = await apiGet<OlderRows<T>>(
				olderRowsPath(handle, list, cursor)
			);
			setRows((current) => withOlderRows(current, cursor, page));
		} catch (error) {
			toast.error(problemText(error, "Could not load more. Try again."));
		} finally {
			setLoading(false);
		}
	}

	return { end: { loading, more: rows.more, onMore }, rows: allRows(rows) };
}
