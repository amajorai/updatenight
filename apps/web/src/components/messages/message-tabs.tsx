"use client";

import { MESSAGE_BOXES, type MessageBox } from "@updatenight/types";
import Link from "next/link";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import { BOX_PATHS } from "@/src/lib/messages";
import { useUnreadCounts } from "./use-unread-messages";

const LABELS: Record<MessageBox, string> = {
	messages: "All messages",
	requests: "Requests",
};

/** Moves between the conversations and the requests to decide on. */
export function MessageTabs({ box }: { box: MessageBox }) {
	const unread = useUnreadCounts();
	return (
		<nav aria-label="Messages" className="mt-6 mb-5 flex gap-2" data-tab-row="">
			{MESSAGE_BOXES.map((value) => (
				<Link
					aria-current={value === box ? "page" : undefined}
					className={pillClass(value === box)}
					data-tab={value}
					href={BOX_PATHS[value]}
					key={value}
				>
					{LABELS[value]}
					{unread && unread[value] > 0 && (
						<span className="tabular-nums opacity-70">
							{unread[value]}
							<span className="sr-only"> unread</span>
						</span>
					)}
				</Link>
			))}
		</nav>
	);
}
