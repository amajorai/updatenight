"use client";

import { type QueryKey, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import type { AdminActionResult } from "@updatenight/ui/lib/admin/action-result";
import { useCallback, useMemo } from "react";

export interface OptimisticWrite<TRow> {
	/** The change shown at once, before the server answers. */
	apply: (rows: TRow[]) => TRow[];
	/** Toast when the server refuses without a message of its own. */
	failure: string;
	request: () => Promise<AdminActionResult>;
	/** Toast when the write succeeds; none when left out. */
	success?: string;
}

/**
 * The rows of one admin table in the React Query cache: read them, patch them
 * in place, refetch them, and write to the server optimistically (patch
 * first, refetch and toast the error when the server refuses).
 * `queryKey` must keep its identity between renders (a constant or useMemo).
 */
export function useAdminRows<TRow>({
	initialData,
	queryFn,
	queryKey,
}: {
	initialData?: TRow[];
	queryFn: () => Promise<TRow[]>;
	queryKey: QueryKey;
}) {
	const queryClient = useQueryClient();
	const { notify } = useAdminKit();
	const { data, isFetching } = useQuery({ initialData, queryFn, queryKey });

	const current = useCallback(
		() => queryClient.getQueryData<TRow[]>(queryKey) ?? [],
		[queryClient, queryKey]
	);
	const replace = useCallback(
		(rows: TRow[]) => queryClient.setQueryData<TRow[]>(queryKey, rows),
		[queryClient, queryKey]
	);
	const patch = useCallback(
		(updater: (rows: TRow[]) => TRow[]) =>
			queryClient.setQueryData<TRow[]>(queryKey, (prev) => updater(prev ?? [])),
		[queryClient, queryKey]
	);
	const invalidate = useCallback(
		() => queryClient.invalidateQueries({ queryKey }),
		[queryClient, queryKey]
	);
	const write = useCallback(
		async ({
			apply,
			failure,
			request,
			success,
		}: OptimisticWrite<TRow>): Promise<boolean> => {
			patch(apply);
			const result = await request();
			if (!result.ok) {
				invalidate();
				notify.error(result.error ?? failure);
				return false;
			}
			if (success) {
				notify.success(success);
			}
			return true;
		},
		[invalidate, notify, patch]
	);

	const rows = useMemo(() => data ?? [], [data]);
	return {
		current,
		invalidate,
		loading: isFetching,
		patch,
		replace,
		rows,
		write,
	};
}
