import type { AgentWriteTools } from "./agent-tools.ts";
import { saveToolTool, unsaveToolTool } from "./agent-tools-library.ts";
import {
	deletePostTool,
	editPostTool,
	postUpdateTool,
} from "./agent-tools-posts.ts";
import { changeDisplayNameTool } from "./agent-tools-profile.ts";
import { requestToolTool } from "./agent-tools-request.ts";

/** Every write tool of the agent, by the name the model calls it with. */
export const agentWriteTools: AgentWriteTools = {
	postUpdate: postUpdateTool,
	editPost: editPostTool,
	deletePost: deletePostTool,
	saveTool: saveToolTool,
	unsaveTool: unsaveToolTool,
	requestTool: requestToolTool,
	changeDisplayName: changeDisplayNameTool,
};
