import type {
	ConversationList as Conversations,
	MessageBox,
} from "@updatenight/types";
import { PageShell } from "@/src/components/page-shell";
import { listApiPath } from "@/src/lib/messages";
import { serverFetch } from "@/src/lib/server-api";
import { ConversationList } from "./conversation-list";
import { MessageTabs } from "./message-tabs";
import { MessagesHeader } from "./messages-header";

/** The Messages page, open on one of its two lists. */
export async function MessageBoxPage({ box }: { box: MessageBox }) {
	const initial = await serverFetch<Conversations>(listApiPath(box));
	return (
		<PageShell width="narrow">
			<MessagesHeader />
			<div className="relative" data-swipe-tabs="">
				<MessageTabs box={box} />
				<ConversationList box={box} initial={initial} />
			</div>
		</PageShell>
	);
}
