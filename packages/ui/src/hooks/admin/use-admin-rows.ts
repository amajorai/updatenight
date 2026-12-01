"use client";

import { type QueryKey, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	type AdminTaskMessages,
	useAdminTask,
} from "@updatenight/ui/hooks/admin/use-admin-task";
import { useCallback, useMemo } from "react";

export interface OptimisticWrite<TRow> extends AdminTaskMessages {
	/** The change shown at once, before the server answers. */
	apply: (rows: TRow[]) => TRow[];
	/** The server call; it may throw or return `{ ok: false }`. */
	request: () => Promise<unknown>;
}

/**
 * The rows of one admin table in the React Query cache: read them, patch them
 * in place, refetch them, and write to the server optimistically (patch
 * first, refetch and toast the error when the write fails).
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
	const runTask = useAdminTask();
	const { data, isFetching } = useQuery({
		initialData,
		// Called without React Query's context: a Next server action would try
		// to send it (with its AbortSignal) to the server.
		queryFn: () => queryFn(),
		queryKey,
	});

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
			request,
			...messages
		}: OptimisticWrite<TRow>): Promise<boolean> => {
			patch(apply);
			const ok = await runTask(request, messages);
			if (!ok) {
				invalidate();
			}
			return ok;
		},
		[invalidate, patch, runTask]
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

export type AdminRows<TRow> = ReturnType<typeof useAdminRows<TRow>>;
