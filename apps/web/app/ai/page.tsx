"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { lazy, Suspense } from "react";

const AgentChat = lazy(() =>
	import("@/src/components/agent-elements/agent-chat").then((m) => ({
		default: m.AgentChat,
	}))
);

export default function AiPage() {
	const { messages, sendMessage, status, stop } = useChat({
		transport: new DefaultChatTransport({
			api: `${process.env.NEXT_PUBLIC_SERVER_URL}/ai`,
			credentials: "include",
		}),
	});

	return (
		<Suspense>
			<AgentChat
				className="h-full px-4 py-4"
				emptyStatePosition="center"
				messages={messages}
				onSend={(message) => sendMessage({ text: message.content })}
				onStop={stop}
				status={status}
				suggestions={[
					{ id: "1", label: "What's new today?", value: "What's new today?" },
					{
						id: "2",
						label: "Summarize recent tools",
						value: "Summarize recent tools",
					},
					{
						id: "3",
						label: "Show trending MCPs",
						value: "What are the trending MCP servers?",
					},
				]}
			/>
		</Suspense>
	);
}
