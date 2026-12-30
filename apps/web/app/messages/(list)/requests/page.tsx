import type { Metadata } from "next";
import { MessageBoxPage } from "@/src/components/messages/message-box-page";
import { BOX_PATHS } from "@/src/lib/messages";
import { requireMessages } from "@/src/lib/messages-server";

export const metadata: Metadata = { title: "Message requests" };

export default async function MessageRequestsPage() {
	await requireMessages(BOX_PATHS.requests);
	return <MessageBoxPage box="requests" />;
}
