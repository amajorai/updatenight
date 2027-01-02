import { Settings2 } from "lucide-react";
import Link from "next/link";
import { QUIET_LINK } from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { placeName } from "@/src/lib/names";
import { MESSAGE_SETTINGS_ID } from "./message-settings-id";

/** The head of the Messages page, the same while its list loads. */
export function MessagesHeader() {
	return (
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
	);
}
