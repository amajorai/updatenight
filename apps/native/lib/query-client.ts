import { QueryClient } from "@tanstack/react-query";

import { shouldRetry } from "./error-words";

export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			staleTime: 5 * 60 * 1000,
			retry: shouldRetry,
			refetchOnWindowFocus: false,
		},
	},
});
