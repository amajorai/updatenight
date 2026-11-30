import { statusMessage } from "./tui-text.ts";

/**
 * Follows one list request of a tab: hands the result over and clears the
 * loading flag unless the request was cancelled, and puts
 * "<label> failed: <reason>" in the status line when it fails.
 */
export function followListRequest<T>(
	request: Promise<T>,
	signal: AbortSignal,
	handlers: {
		readonly label: string;
		readonly onLoaded: (result: T) => void;
		readonly setLoading: (loading: boolean) => void;
		readonly setStatus: (status: string | null) => void;
	},
): void {
	void request
		.then((result) => {
			if (!signal.aborted) {
				handlers.onLoaded(result);
			}
		})
		.catch((error: unknown) => {
			if (!signal.aborted) {
				handlers.setStatus(
					`${handlers.label} failed: ${statusMessage(error)}`,
				);
			}
		})
		.finally(() => {
			if (!signal.aborted) {
				handlers.setLoading(false);
			}
		});
}
