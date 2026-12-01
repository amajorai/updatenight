"use client";

import type { UIMessage } from "ai";
import type React from "react";
import { useMemo } from "react";
import { ErrorMessage } from "./error-message";
import { Markdown } from "./markdown";
import {
	isErrorPart,
	isTextPart,
	isV5ToolPart,
	type ToolPartBase,
	type ToolRendererProps,
} from "./message-list-utils";
import type { CustomToolRendererProps } from "./types";
import { firstSegment } from "./utils/first-segment";
import { normalizeAssistantToolParts } from "./utils/tool-part-normalizer";

interface NestedToolsData {
	nestedToolIds: Set<string>;
	nestedToolsMap: Map<string, ToolPartBase[]>;
}

function buildNestedToolsData(
	parts: unknown[],
	taskPartIds: Set<string>
): NestedToolsData {
	const nestedToolsMap = new Map<string, ToolPartBase[]>();
	const nestedToolIds = new Set<string>();
	for (const part of parts) {
		if (!isV5ToolPart(part)) {
			continue;
		}
		if (part.type === "tool-TaskOutput") {
			continue;
		}
		if (!part.toolCallId?.includes(":")) {
			continue;
		}
		const parentId = firstSegment(part.toolCallId, ":");
		if (!taskPartIds.has(parentId)) {
			continue;
		}
		const existing = nestedToolsMap.get(parentId);
		if (existing) {
			existing.push(part);
		} else {
			nestedToolsMap.set(parentId, [part]);
		}
		nestedToolIds.add(part.toolCallId);
	}
	return { nestedToolsMap, nestedToolIds };
}

function processToolPart(
	part: ToolPartBase,
	index: number,
	msgId: string,
	isLast: boolean,
	isStreaming: boolean,
	suppressQuestionTool: boolean,
	nestedToolIds: Set<string>,
	nestedToolsMap: Map<string, ToolPartBase[]>,
	ToolRendererComponent: React.ComponentType<ToolRendererProps>,
	toolRenderers:
		| Record<string, React.ComponentType<CustomToolRendererProps>>
		| undefined
): React.ReactNode | null {
	if (suppressQuestionTool && part.type === "tool-Question") {
		return null;
	}
	if (part.toolCallId && nestedToolIds.has(part.toolCallId)) {
		return null;
	}
	const chatStreamingStatus = isLast && isStreaming ? "streaming" : undefined;
	const toolCallId = part.toolCallId;
	const nestedTools =
		(part.type === "tool-Task" || part.type === "tool-Agent") && toolCallId
			? (nestedToolsMap.get(toolCallId) ?? [])
			: undefined;
	return (
		<ToolRendererComponent
			chatStatus={chatStreamingStatus}
			key={part.toolCallId ?? `${msgId}-tool-${index}`}
			nestedTools={nestedTools}
			part={part}
			toolRenderers={toolRenderers}
		/>
	);
}

function buildAssistantElements(
	parts: unknown[],
	msgId: string,
	isLast: boolean,
	isStreaming: boolean,
	suppressQuestionTool: boolean,
	ToolRendererComponent: React.ComponentType<ToolRendererProps>,
	toolRenderers:
		| Record<string, React.ComponentType<CustomToolRendererProps>>
		| undefined
): React.ReactNode[] {
	const taskPartIds = new Set(
		parts
			.filter(
				(p): p is ToolPartBase =>
					isV5ToolPart(p) &&
					(p.type === "tool-Task" || p.type === "tool-Agent") &&
					typeof p.toolCallId === "string"
			)
			.map((p) => p.toolCallId as string)
	);
	const { nestedToolsMap, nestedToolIds } = buildNestedToolsData(
		parts,
		taskPartIds
	);
	const elems: React.ReactNode[] = [];
	let i = 0;
	while (i < parts.length) {
		const part = parts[i];
		if (!part) {
			i++;
			continue;
		}
		if (isV5ToolPart(part) && part.type === "tool-TaskOutput") {
			i++;
			continue;
		}
		if (isTextPart(part)) {
			if (part.text) {
				elems.push(
					<div
						className="group/assistant-text text-[14px]"
						key={`${msgId}-text-${i}`}
					>
						<Markdown
							className="leading-relaxed [&_p]:leading-relaxed"
							content={part.text}
						/>
					</div>
				);
			}
			i++;
			continue;
		}
		if (isErrorPart(part)) {
			elems.push(
				<ErrorMessage
					key={`${msgId}-error-${i}`}
					message={part.message}
					title={part.title}
				/>
			);
			i++;
			continue;
		}
		if (isV5ToolPart(part)) {
			const node = processToolPart(
				part,
				i,
				msgId,
				isLast,
				isStreaming,
				suppressQuestionTool,
				nestedToolIds,
				nestedToolsMap,
				ToolRendererComponent,
				toolRenderers
			);
			if (node) {
				elems.push(node);
			}
			i++;
			continue;
		}
		i++;
	}
	return elems;
}

export function AssistantParts({
	msg,
	isLast,
	isStreaming,
	suppressQuestionTool,
	ToolRendererComponent,
	toolRenderers,
}: {
	msg: UIMessage;
	isLast: boolean;
	isStreaming: boolean;
	suppressQuestionTool: boolean;
	ToolRendererComponent: React.ComponentType<ToolRendererProps>;
	toolRenderers?: Record<string, React.ComponentType<CustomToolRendererProps>>;
}) {
	const parts = useMemo(
		() => normalizeAssistantToolParts(msg.parts ?? []) as unknown[],
		[msg.parts]
	);

	const elements = useMemo(
		() =>
			buildAssistantElements(
				parts,
				msg.id,
				isLast,
				isStreaming,
				suppressQuestionTool,
				ToolRendererComponent,
				toolRenderers
			),
		[
			parts,
			msg.id,
			isLast,
			isStreaming,
			suppressQuestionTool,
			ToolRendererComponent,
			toolRenderers,
		]
	);

	if (elements.length > 1) {
		return (
			<div className="group/assistant-turn flex flex-col gap-3">{elements}</div>
		);
	}

	return <div className="group/assistant-turn">{elements}</div>;
}
