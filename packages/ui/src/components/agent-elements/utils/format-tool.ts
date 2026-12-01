interface CachedToolState {
	inputJson: string;
	outputJson: string;
	state: string | undefined;
}

const MAX_CACHE_SIZE = 500;
const toolStateCache = new Map<string, CachedToolState>();

function getToolStateSnapshot(part: Record<string, unknown>): CachedToolState {
	return {
		state: part.state as string | undefined,
		inputJson: JSON.stringify(part.input || {}),
		outputJson: JSON.stringify(part.output || {}),
	};
}

function hasToolStateChanged(
	toolCallId: string,
	part: Record<string, unknown>
): boolean {
	const cached = toolStateCache.get(toolCallId);
	const current = getToolStateSnapshot(part);

	if (!cached) {
		if (toolStateCache.size >= MAX_CACHE_SIZE) {
			const firstKey = toolStateCache.keys().next().value;
			if (firstKey !== undefined) {
				toolStateCache.delete(firstKey);
			}
		}
		toolStateCache.set(toolCallId, current);
		return true;
	}

	const changed =
		cached.state !== current.state ||
		cached.inputJson !== current.inputJson ||
		cached.outputJson !== current.outputJson;

	if (changed) {
		toolStateCache.set(toolCallId, current);
	}

	return changed;
}

function arePartsEqual(
	prev: Record<string, unknown>,
	next: Record<string, unknown>
): boolean {
	if (prev.toolCallId !== next.toolCallId) {
		return false;
	}
	if (prev.type !== next.type) {
		return false;
	}

	const toolCallId = next.toolCallId as string | undefined;
	if (!toolCallId) {
		return prev.state === next.state;
	}

	const changed = hasToolStateChanged(toolCallId, next);
	return !changed;
}

function isToolCompleted(part: Record<string, unknown>): boolean {
	if (part.output !== undefined && part.output !== null) {
		return true;
	}
	if (part.state === "error") {
		return true;
	}
	if (part.state === "result") {
		return true;
	}
	return false;
}

/** Deep compare function for tool part props. Used with React.memo(). */
export function areToolPropsEqual(
	prevProps: { part: Record<string, unknown>; chatStatus?: string },
	nextProps: { part: Record<string, unknown>; chatStatus?: string }
): boolean {
	const partsEqual = arePartsEqual(prevProps.part, nextProps.part);
	if (!partsEqual) {
		return false;
	}
	if (isToolCompleted(nextProps.part)) {
		return true;
	}
	if (prevProps.chatStatus !== nextProps.chatStatus) {
		return false;
	}
	return true;
}

/** Returns true when a tool part has not yet produced output */
export function isPartPending(part: Record<string, unknown>): boolean {
	return part.state !== "output-available" && part.state !== "output-error";
}

/** Get tool status from part state */
export function getToolStatus(
	part: Record<string, unknown>,
	chatStatus?: string
) {
	const basePending =
		part.state !== "output-available" && part.state !== "output-error";
	const output = part.output as Record<string, unknown> | undefined;
	const isError =
		part.state === "output-error" ||
		(part.state === "output-available" && output?.success === false);
	const isSuccess = part.state === "output-available" && !isError;
	const isPending = basePending && chatStatus === "streaming";
	const isInterrupted =
		basePending && chatStatus !== "streaming" && chatStatus !== undefined;

	return { isPending, isError, isSuccess, isInterrupted };
}
