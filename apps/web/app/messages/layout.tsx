import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { areMessagesOn } from "@/src/lib/messages-server";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = { robots: NO_INDEX };

export default async function MessagesLayout({
	children,
}: {
	children: ReactNode;
}) {
	// Here and not only in the pages: above loading.tsx the answer is a real 404.
	if (!(await areMessagesOn())) {
		notFound();
	}
	return children;
}
