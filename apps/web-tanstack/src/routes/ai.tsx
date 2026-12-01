import { useChat } from "@ai-sdk/react";
import { createFileRoute } from "@tanstack/react-router";
import { env } from "@updatenight/env/web";
import { DefaultChatTransport } from "ai";
import { lazy, Suspense } from "react";

const AgentChat = lazy(() =>
	import("@updatenight/ui/components/agent-elements/agent-chat").then((m) => ({
		default: m.AgentChat,
	})),
);

export const Route = createFileRoute("/ai")({
	component: RouteComponent,
});

function RouteComponent() {
	const { messages, sendMessage, status, stop } = useChat({
		transport: new DefaultChatTransport({
			api: `${env.VITE_SERVER_URL}/ai`,
			credentials: "include",
		}),
	});

	return (
		<Suspense>
			<AgentChat
				messages={messages}
				status={status}
				onSend={(message) => sendMessage({ text: message.content })}
				onStop={stop}
				className="h-full px-4 py-4"
				emptyStatePosition="center"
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
