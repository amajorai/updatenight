"use client";

import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import Loader from "@updatenight/ui/components/loader";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { closePostHistory, HISTORY_PARAM } from "./history-address";

const HistoryPanel = dynamic(
	() => import("./history-panel").then((module) => module.HistoryPanel),
	{ loading: () => <Loader />, ssr: false }
);

/**
 * The edit history of the post named in the address: a dialog, or a drawer on
 * phones. Once in the root layout, inside a Suspense boundary because it reads
 * the query, so a post that is on a page twice still opens one. The address
 * gives Back its step, so the drawer on phones adds none of its own.
 */
export function PostHistoryHost({ signedInHint }: { signedInHint: boolean }) {
	const postId = useSearchParams().get(HISTORY_PARAM);
	// Kept while the dialog closes, so its content does not go before it does.
	const [shown, setShown] = useState(postId);
	if (postId && postId !== shown) {
		setShown(postId);
	}
	return (
		<Credenza
			backStep={false}
			onOpenChange={(next) => {
				if (!next) {
					closePostHistory();
				}
			}}
			open={Boolean(postId)}
		>
			<CredenzaContent className="gap-4 sm:max-w-xl">
				<CredenzaHeader>
					<CredenzaTitle>Edit history</CredenzaTitle>
					<CredenzaDescription>
						New words are underlined, removed words are crossed out.
					</CredenzaDescription>
				</CredenzaHeader>
				<div className="flex min-w-0 flex-col gap-3 pb-5 sm:max-h-[65svh] sm:overflow-y-auto sm:overscroll-contain sm:pb-0">
					{shown && <HistoryPanel postId={shown} signedInHint={signedInHint} />}
				</div>
			</CredenzaContent>
		</Credenza>
	);
}
