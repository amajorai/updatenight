import type { Metadata } from "next";
import { MessageBoxPage } from "@/src/components/messages/message-box-page";
import { BOX_PATHS } from "@/src/lib/messages";
import { requireMessages } from "@/src/lib/messages-server";
import { placeName } from "@/src/lib/names";

export const metadata: Metadata = { title: placeName("/messages") };

export default async function MessagesPage() {
	await requireMessages(BOX_PATHS.messages);
	return <MessageBoxPage box="messages" />;
}
