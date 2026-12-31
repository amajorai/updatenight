import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import type { ReactNode } from "react";
import { PageShell } from "@/src/components/page-shell";

/**
 * One card in the middle of the page: what the pages behind an email link
 * (confirm, unsubscribe, settings) show, in the shape of the deal invite
 * unsubscribe page.
 */
export function NewsletterNotice({
	children,
	text,
	title,
}: {
	children?: ReactNode;
	text: ReactNode;
	title: string;
}) {
	return (
		<PageShell className="max-w-lg" width="narrow">
			<Card>
				<CardHeader>
					<CardTitle>
						<h1 className="[font-family:inherit] [letter-spacing:inherit]">
							{title}
						</h1>
					</CardTitle>
					<CardDescription>{text}</CardDescription>
				</CardHeader>
				{children && <CardContent>{children}</CardContent>}
			</Card>
		</PageShell>
	);
}

/** A quiet link under the action of a notice. */
export const NOTICE_LINK =
	"font-medium text-foreground underline underline-offset-2 hover:no-underline";
