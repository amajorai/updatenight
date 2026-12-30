"use client";

import { type QueryKey, useQueryClient } from "@tanstack/react-query";
import { useAdminRows } from "@updatenight/ui/hooks/admin/use-admin-rows";
import { useCallback, useMemo, useState } from "react";

/**
 * The rows of an admin table with a search the server answers. A list holds
 * the newest rows only; the search reaches the older ones. Each search has
 * its own place in the cache, next to the whole list.
 * `queryKey` must keep its identity between renders (a constant or useMemo).
 */
export function useSearchedRows<TRow>({
	initialData,
	queryFn,
	queryKey,
}: {
	initialData?: TRow[];
	queryFn: (search?: string) => Promise<TRow[]>;
	queryKey: QueryKey;
}) {
	const queryClient = useQueryClient();
	// Null until the first search: only then are the rows of the page load
	// still the ones to start from.
	const [search, setSearch] = useState<string | null>(null);
	const searchKey = useMemo(
		() => (search ? [...queryKey, search] : queryKey),
		[queryKey, search]
	);
	const rows = useAdminRows<TRow>({
		initialData: search === null ? initialData : undefined,
		queryFn: () => (search ? queryFn(search) : queryFn()),
		queryKey: searchKey,
	});
	const onSearch = useCallback(
		(text: string) => {
			// A row changed in one of these lists is old in the others.
			queryClient.invalidateQueries({ queryKey });
			setSearch(text.trim());
		},
		[queryClient, queryKey]
	);
	return { ...rows, onSearch };
}
