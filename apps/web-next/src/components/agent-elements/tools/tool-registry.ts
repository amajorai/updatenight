import {
	IconEye as Eye,
	IconFileCode as FileCode2,
	IconFilePlus as FilePlus,
	IconFolderSearch as FolderSearch,
	IconGitBranch as GitBranch,
	IconGlobe as Globe,
	IconChecklist as ListTodo,
	IconLogout as LogOut,
	IconSearch as Search,
	IconSparkles as Sparkles,
	IconTerminal2 as Terminal,
	IconCircleX as XCircle,
} from "@tabler/icons-react";
import type React from "react";

const WORKTREE_PATH_RE = /\.21st\/worktrees\/[^/]+\/[^/]+\/(.+)$/;

export type ToolVariant = "simple" | "collapsible";

export interface ToolMeta {
	icon: React.ComponentType<{ className?: string }>;
	subtitle?: (part: Record<string, unknown>) => string;
	title: (part: Record<string, unknown>) => string;
	variant: ToolVariant;
}

function getDisplayPath(filePath: string): string {
	if (!filePath) {
		return "";
	}
	const prefixes = [
		"/project/sandbox/repo/",
		"/project/sandbox/",
		"/project/",
		"/workspace/",
	];
	for (const prefix of prefixes) {
		if (filePath.startsWith(prefix)) {
			return filePath.slice(prefix.length);
		}
	}
	const worktreeMatch = filePath.match(WORKTREE_PATH_RE);
	if (worktreeMatch?.[1]) {
		return worktreeMatch[1];
	}
	if (filePath.startsWith("/")) {
		const parts = filePath.split("/");
		const rootIndicators = ["apps", "packages", "src", "lib", "components"];
		const rootIndex = parts.findIndex((p) => rootIndicators.includes(p));
		if (rootIndex > 0) {
			return parts.slice(rootIndex).join("/");
		}
	}
	return filePath;
}

function calculateDiffStats(oldString: string, newString: string) {
	const oldLines = oldString.split("\n");
	const newLines = newString.split("\n");
	const maxLines = Math.max(oldLines.length, newLines.length);
	let addedLines = 0;
	let removedLines = 0;
	for (let i = 0; i < maxLines; i++) {
		if (oldLines[i] !== undefined && newLines[i] !== undefined) {
			if (oldLines[i] !== newLines[i]) {
				removedLines++;
				addedLines++;
			}
		} else if (oldLines[i] !== undefined) {
			removedLines++;
		} else if (newLines[i] !== undefined) {
			addedLines++;
		}
	}
	return { addedLines, removedLines };
}

export const toolRegistry: Record<string, ToolMeta> = {
	"tool-Task": {
		icon: Sparkles,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			const input = part.input as Record<string, unknown> | undefined;
			const subagentType = (input?.subagent_type as string) || "Agent";
			return isPending
				? `Running ${subagentType}`
				: `${subagentType} completed`;
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const desc = (input?.description as string) || "";
			return desc.length > 50 ? `${desc.slice(0, 47)}...` : desc;
		},
		variant: "simple",
	},
	"tool-Agent": {
		icon: Sparkles,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			const input = part.input as Record<string, unknown> | undefined;
			const subagentType = (input?.subagent_type as string) || "Agent";
			return isPending
				? `Running ${subagentType}`
				: `${subagentType} completed`;
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const desc = (input?.description as string) || "";
			return desc.length > 50 ? `${desc.slice(0, 47)}...` : desc;
		},
		variant: "simple",
	},
	"tool-Skill": {
		icon: Sparkles,
		title: () => "Skill",
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			return (input?.skill as string) || "";
		},
		variant: "simple",
	},
	"tool-Grep": {
		icon: Search,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			if (isPending) {
				return "Grepping";
			}
			const output = part.output as Record<string, unknown> | undefined;
			const numFiles = (output?.numFiles as number) || 0;
			return numFiles > 0 ? `Grepped ${numFiles} files` : "No matches";
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const pattern = (input?.pattern as string) || "";
			const path = (input?.path as string) || "";
			if (path) {
				const combined = `${pattern} in ${getDisplayPath(path)}`;
				return combined.length > 40 ? `${combined.slice(0, 37)}...` : combined;
			}
			return pattern.length > 40 ? `${pattern.slice(0, 37)}...` : pattern;
		},
		variant: "simple",
	},
	"tool-Glob": {
		icon: FolderSearch,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			if (isPending) {
				return "Exploring files";
			}
			const output = part.output as Record<string, unknown> | undefined;
			const numFiles = (output?.numFiles as number) || 0;
			return numFiles > 0 ? `Found ${numFiles} files` : "No files found";
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const pattern = (input?.pattern as string) || "";
			return pattern.length > 40 ? `${pattern.slice(0, 37)}...` : pattern;
		},
		variant: "simple",
	},
	"tool-Read": {
		icon: Eye,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			return isPending ? "Reading" : "Read";
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const filePath = (input?.file_path as string) || "";
			if (!filePath) {
				return "";
			}
			return filePath.split("/").pop() || "";
		},
		variant: "simple",
	},
	"tool-Edit": {
		icon: FileCode2,
		title: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const filePath = (input?.file_path as string) || "";
			if (!filePath) {
				return "Edit";
			}
			return filePath.split("/").pop() || "Edit";
		},
		subtitle: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			if (isPending) {
				return "";
			}
			const input = part.input as Record<string, unknown> | undefined;
			const oldString = (input?.old_string as string) || "";
			const newString = (input?.new_string as string) || "";
			if (!(oldString || newString)) {
				return "";
			}
			if (oldString !== newString) {
				const { addedLines, removedLines } = calculateDiffStats(
					oldString,
					newString
				);
				return `+${addedLines} -${removedLines}`;
			}
			return "";
		},
		variant: "simple",
	},
	"tool-Write": {
		icon: FilePlus,
		title: () => "Create",
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const filePath = (input?.file_path as string) || "";
			if (!filePath) {
				return "";
			}
			return filePath.split("/").pop() || "";
		},
		variant: "simple",
	},
	"tool-Bash": {
		icon: Terminal,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			return isPending ? "Running command" : "Ran command";
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const command = (input?.command as string) || "";
			if (!command) {
				return "";
			}
			let normalized = command.replace(/\\\s*\n\s*/g, " ").trim();
			normalized = normalized.replace(
				/\/(?:Users|home|root)\/[^\s"']+/g,
				(match: string) => getDisplayPath(match)
			);
			return normalized.length > 50
				? `${normalized.slice(0, 47)}...`
				: normalized;
		},
		variant: "simple",
	},
	"tool-WebFetch": {
		icon: Globe,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			return isPending ? "Fetching" : "Fetched";
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const url = (input?.url as string) || "";
			try {
				return new URL(url).hostname.replace("www.", "");
			} catch {
				return url.slice(0, 30);
			}
		},
		variant: "simple",
	},
	"tool-WebSearch": {
		icon: Search,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			return isPending ? "Searching web" : "Searched web";
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const query = (input?.query as string) || "";
			return query.length > 40 ? `${query.slice(0, 37)}...` : query;
		},
		variant: "collapsible",
	},
	"tool-TodoWrite": {
		icon: ListTodo,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			const input = part.input as Record<string, unknown> | undefined;
			const action = (input?.action as string) || "update";
			if (isPending) {
				return action === "add" ? "Adding todo" : "Updating todos";
			}
			return action === "add" ? "Added todo" : "Updated todos";
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const todos = (input?.todos as unknown[]) || [];
			if (todos.length === 0) {
				return "";
			}
			return `${todos.length} ${todos.length === 1 ? "item" : "items"}`;
		},
		variant: "simple",
	},
	"tool-PlanWrite": {
		icon: Sparkles,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			const input = part.input as Record<string, unknown> | undefined;
			const action = (input?.action as string) || "create";
			if (isPending) {
				if (action === "create") {
					return "Creating plan";
				}
				if (action === "approve") {
					return "Approving plan";
				}
				return "Updating plan";
			}
			const plan = input?.plan as Record<string, unknown> | undefined;
			const status = plan?.status;
			if (status === "awaiting_approval") {
				return "Plan ready for review";
			}
			if (status === "approved") {
				return "Plan approved";
			}
			if (status === "completed") {
				return "Plan completed";
			}
			return action === "create" ? "Created plan" : "Updated plan";
		},
		variant: "simple",
	},
	"tool-ExitPlanMode": {
		icon: LogOut,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			return isPending ? "Finishing plan" : "Plan complete";
		},
		variant: "simple",
	},
	"tool-NotebookEdit": {
		icon: FileCode2,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			return isPending ? "Editing notebook" : "Edited notebook";
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const filePath = (input?.file_path as string) || "";
			if (!filePath) {
				return "";
			}
			return filePath.split("/").pop() || "";
		},
		variant: "simple",
	},
	"tool-BashOutput": {
		icon: Terminal,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			return isPending ? "Getting output" : "Command output";
		},
		subtitle: (part) => {
			const output = part.output;
			if (typeof output === "string" && output.trim()) {
				return output.trim();
			}
			const input = part.input as Record<string, unknown> | undefined;
			const command = (input?.command as string) || "";
			if (!command) {
				return "";
			}
			let normalized = command.replace(/\\\s*\n\s*/g, " ").trim();
			normalized = normalized.replace(
				/\/(?:Users|home|root)\/[^\s"']+/g,
				(match: string) => getDisplayPath(match)
			);
			return normalized.length > 50
				? `${normalized.slice(0, 47)}...`
				: normalized;
		},
		variant: "simple",
	},
	"tool-KillShell": {
		icon: XCircle,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			return isPending ? "Stopping shell" : "Shell stopped";
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			const pid = input?.pid;
			return typeof pid === "number" ? `pid ${pid}` : "";
		},
		variant: "simple",
	},
	"tool-cloning": {
		icon: GitBranch,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			return isPending ? "Cloning repo" : "Repo cloned";
		},
		subtitle: (part) => {
			const input = part.input as Record<string, unknown> | undefined;
			return (input?.repo as string) ?? "";
		},
		variant: "simple",
	},
	"tool-Thinking": {
		icon: Sparkles,
		title: (part) => {
			const isPending =
				part.state !== "output-available" && part.state !== "output-error";
			return isPending ? "Thinking..." : "Thought";
		},
		variant: "collapsible",
	},
};

// MCP tool parsing
const MCP_TOOL_PREFIX = "tool-mcp__";

export interface McpToolInfo {
	category: string;
	displayName: string;
	serverName: string;
	toolName: string;
}

const BUILTIN_MCP_TOOLS: Record<string, McpToolInfo> = {
	"tool-ListMcpResources": {
		serverName: "mcp",
		toolName: "list_resources",
		displayName: "List Resources",
		category: "list",
	},
	"tool-ListMcpResourcesTool": {
		serverName: "mcp",
		toolName: "list_resources",
		displayName: "List Resources",
		category: "list",
	},
	"tool-ReadMcpResource": {
		serverName: "mcp",
		toolName: "read_resource",
		displayName: "Read Resource",
		category: "get",
	},
	"tool-ReadMcpResourceTool": {
		serverName: "mcp",
		toolName: "read_resource",
		displayName: "Read Resource",
		category: "get",
	},
};

export function parseMcpToolType(partType: string): McpToolInfo | null {
	const builtin = BUILTIN_MCP_TOOLS[partType];
	if (builtin) {
		return builtin;
	}
	if (!partType.startsWith(MCP_TOOL_PREFIX)) {
		return null;
	}
	const withoutPrefix = partType.slice(MCP_TOOL_PREFIX.length);
	const separatorIndex = withoutPrefix.indexOf("__");
	if (separatorIndex === -1) {
		return null;
	}
	const serverName = withoutPrefix.slice(0, separatorIndex);
	const toolName = withoutPrefix.slice(separatorIndex + 2);
	return {
		serverName,
		toolName,
		displayName: toolName
			.replace(/_/g, " ")
			.replace(/\b\w/g, (c) => c.toUpperCase())
			.trim(),
		category: "other",
	};
}
