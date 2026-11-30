import type { StepState, TimelineStep } from "../types/timeline";

function calculateDiffStatsFromPatch(
	patches: Array<{ lines?: string[] }>
): string | undefined {
	let addedLines = 0;
	let removedLines = 0;

	for (const patch of patches) {
		if (!patch.lines) {
			continue;
		}
		for (const line of patch.lines) {
			if (line.startsWith("+")) {
				addedLines++;
			} else if (line.startsWith("-")) {
				removedLines++;
			}
		}
	}

	if (addedLines === 0 && removedLines === 0) {
		return;
	}

	const parts: string[] = [];
	if (addedLines > 0) {
		parts.push(`+${addedLines}`);
	}
	if (removedLines > 0) {
		parts.push(`-${removedLines}`);
	}
	return parts.join(" ");
}

function getDiffLinesFromPatch(
	patches: Array<{ lines?: string[] }>
): { type: "add" | "remove" | "context"; content: string }[] {
	const result: { type: "add" | "remove" | "context"; content: string }[] = [];

	for (const patch of patches) {
		if (!patch.lines) {
			continue;
		}
		for (const line of patch.lines) {
			if (line.startsWith("+")) {
				result.push({ type: "add", content: line.slice(1) });
			} else if (line.startsWith("-")) {
				result.push({ type: "remove", content: line.slice(1) });
			} else if (line.startsWith(" ")) {
				result.push({ type: "context", content: line.slice(1) });
			}
		}
	}

	return result;
}

export function mapToolStateToStepState(
	aiState: "partial-call" | "call" | "result"
): StepState {
	return aiState === "result" ? "complete" : "animating";
}

export function deriveToolState(
	partState: unknown
): "result" | "partial-call" | "call" {
	if (partState === "output-available") {
		return "result";
	}
	if (partState === "input-streaming") {
		return "partial-call";
	}
	return "call";
}

export function mapToolNameToVariant(
	toolName: string
): "thinking" | "action" | "search" | undefined {
	const lower = toolName.toLowerCase();
	if (lower === "thinking" || lower === "reasoning") {
		return "thinking";
	}
	if (
		lower === "websearch" ||
		lower === "web_search" ||
		lower === "grep" ||
		lower === "glob" ||
		lower === "webfetch" ||
		lower === "web_fetch"
	) {
		return "search";
	}
	return;
}

function extractToolDetail(
	toolName: string,
	args: Record<string, unknown>
): string {
	switch (toolName) {
		case "Bash":
			return args?.command ? String(args.command).slice(0, 80) : "";
		case "Edit":
		case "Write":
		case "Read":
			return args?.file_path
				? (String(args.file_path).split("/").pop() ?? "")
				: "";
		case "Grep":
			return args?.pattern ? String(args.pattern) : "";
		case "Glob":
			return args?.pattern ? String(args.pattern) : "";
		case "WebSearch":
		case "web_search":
			return args?.query ? String(args.query) : "";
		case "WebFetch":
		case "web_fetch":
			return args?.url ? String(args.url).slice(0, 60) : "";
		default:
			return "";
	}
}

type ToolStep = Extract<TimelineStep, { type: "tool-call" }>;

function enrichBashStep(
	step: ToolStep,
	args: Record<string, unknown>,
	state: string,
	result: unknown
): void {
	step.bashCommand = args?.command ? String(args.command) : undefined;
	if (state !== "result" || !result) {
		return;
	}
	if (typeof result === "string") {
		step.bashOutput = result;
		step.bashSuccess = true;
	} else if (typeof result === "object" && result !== null) {
		const r = result as Record<string, unknown>;
		let stdout = "";
		if (typeof r?.stdout === "string") {
			stdout = r.stdout;
		} else if (typeof r?.output === "string") {
			stdout = r.output;
		}
		const stderr = typeof r?.stderr === "string" ? r.stderr : "";
		step.bashOutput = [stdout, stderr]
			.filter(Boolean)
			.join(stdout && stderr ? "\n" : "");
		const exitCode = r?.exitCode ?? r?.exit_code;
		step.bashSuccess = exitCode === undefined ? true : exitCode === 0;
	} else {
		step.bashOutput = JSON.stringify(result);
		step.bashSuccess = true;
	}
}

function enrichWriteStep(
	step: ToolStep,
	args: Record<string, unknown>,
	result: unknown
): void {
	const r = result as Record<string, unknown> | undefined;
	let content = "";
	if (typeof r?.content === "string") {
		content = r.content;
	} else if (typeof args?.content === "string") {
		content = args.content;
	}
	if (content) {
		const lines = content.split("\n");
		step.diffStats = `+${lines.length}`;
		step.diffLines = lines.map((line: string) => ({
			type: "add" as const,
			content: line,
		}));
	}
}

function enrichEditStep(step: ToolStep, result: unknown): void {
	const r = result as Record<string, unknown> | undefined;
	if (Array.isArray(r?.structuredPatch)) {
		step.diffStats = calculateDiffStatsFromPatch(
			r.structuredPatch as Array<{ lines?: string[] }>
		);
		step.diffLines = getDiffLinesFromPatch(
			r.structuredPatch as Array<{ lines?: string[] }>
		);
	}
}

function enrichSearchStep(
	step: ToolStep,
	toolName: string,
	args: Record<string, unknown>
): void {
	const rawQuery = args?.query ?? args?.pattern;
	step.searchQuery = rawQuery ? String(rawQuery) : undefined;
	step.searchSource =
		toolName === "WebSearch" || toolName === "web_search" ? "web" : "code";
}

function enrichThinkingStep(
	step: ToolStep,
	args: Record<string, unknown>,
	result: unknown
): void {
	if (typeof args?.thought === "string") {
		step.thoughtContent = args.thought;
	} else if (typeof result === "string") {
		step.thoughtContent = result;
	}
}

export function mapToolInvocationToStep(
	toolCallId: string,
	toolInvocation: {
		toolName: string;
		args?: Record<string, unknown>;
		state: "partial-call" | "call" | "result";
		result?: unknown;
	}
): ToolStep {
	const { toolName, args = {}, result } = toolInvocation;
	let displayToolName = toolName;
	if (toolName === "PlanWrite") {
		displayToolName = "Plan";
	} else if (toolName === "TodoWrite") {
		displayToolName = "Todo";
	}

	const step: ToolStep = {
		id: toolCallId,
		type: "tool-call",
		toolName: displayToolName,
		toolDetail: extractToolDetail(toolName, args),
		duration: Number.MAX_SAFE_INTEGER,
		toolVariant: mapToolNameToVariant(toolName),
	};

	if (toolName === "Bash") {
		enrichBashStep(step, args, toolInvocation.state, result);
	}

	if (toolName === "Edit" || toolName === "Write" || toolName === "Read") {
		step.filePath = args?.file_path ? String(args.file_path) : undefined;
	}

	if (toolName === "Write") {
		enrichWriteStep(step, args, result);
	}

	if (toolName === "Edit") {
		enrichEditStep(step, result);
	}

	if (
		toolName === "WebSearch" ||
		toolName === "web_search" ||
		toolName === "Grep" ||
		toolName === "Glob"
	) {
		enrichSearchStep(step, toolName, args);
	}

	const lowerToolName = toolName.toLowerCase();
	if (lowerToolName === "thinking" || lowerToolName === "reasoning") {
		enrichThinkingStep(step, args, result);
	}

	return step;
}
