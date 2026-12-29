import type { ConversationDetail } from "@updatenight/types";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConversationView } from "@/src/components/messages/conversation-view";
import { PageShell } from "@/src/components/page-shell";
import { isNotFoundError } from "@/src/lib/api-error";
import { conversationApiPath, conversationPath } from "@/src/lib/messages";
import { requireMessages } from "@/src/lib/messages-server";
import { serverFetch } from "@/src/lib/server-api";

// The tab does not name the other person: a title ends up in the history.
export const metadata: Metadata = { title: "Conversation" };

async function readConversation(id: string): Promise<ConversationDetail> {
	try {
		return await serverFetch<ConversationDetail>(conversationApiPath(id));
	} catch (error) {
		// The same answer for a conversation of other people and for none.
		if (isNotFoundError(error)) {
			notFound();
		}
		throw error;
	}
}

export default async function ConversationPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	await requireMessages(conversationPath(id));
	const conversation = await readConversation(id);
	return (
		<PageShell width="narrow">
			<ConversationView initial={conversation} key={conversation.id} />
		</PageShell>
	);
}
