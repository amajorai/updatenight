import { QueryClient } from "@tanstack/react-query";

/**
 * The React Query client both web apps use: answers stay fresh for 30 seconds
 * and a failed request is retried once.
 *
 * `offlineFirst` is for an app with a service worker (apps/web): the first
 * request always goes out, so the worker can answer it from its stored copy,
 * and retries wait until the connection is back.
 */
export function createQueryClient({
	offlineFirst = false,
}: {
	offlineFirst?: boolean;
} = {}): QueryClient {
	const offline = offlineFirst ? { networkMode: "offlineFirst" as const } : {};
	return new QueryClient({
		defaultOptions: {
			queries: { retry: 1, staleTime: 30_000, ...offline },
			mutations: { ...offline },
		},
	});
}
