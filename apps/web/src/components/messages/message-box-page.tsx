import type {
	ConversationList as Conversations,
	MessageBox,
} from "@updatenight/types";
import { Settings2 } from "lucide-react";
import Link from "next/link";
import { QUIET_LINK } from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { listApiPath } from "@/src/lib/messages";
import { placeName } from "@/src/lib/names";
import { serverFetch } from "@/src/lib/server-api";
import { ConversationList } from "./conversation-list";
import { MESSAGE_SETTINGS_ID } from "./message-settings-id";
import { MessageTabs } from "./message-tabs";

/** The Messages page, open on one of its two lists. */
export async function MessageBoxPage({ box }: { box: MessageBox }) {
	const initial = await serverFetch<Conversations>(listApiPath(box));
	return (
		<PageShell width="narrow">
			<PageHeader
				actions={
					<Link
						className={`${QUIET_LINK} py-2`}
						href={`/account#${MESSAGE_SETTINGS_ID}`}
					>
						<Settings2 aria-hidden="true" className="size-4" />
						Who can message you
					</Link>
				}
				title={placeName("/messages")}
			/>
			<div className="relative" data-swipe-tabs="">
				<MessageTabs box={box} />
				<ConversationList box={box} initial={initial} />
			</div>
		</PageShell>
	);
}
