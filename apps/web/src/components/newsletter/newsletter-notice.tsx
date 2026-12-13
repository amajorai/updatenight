import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import type { ReactNode } from "react";

const SHELL = "container mx-auto max-w-lg px-4 py-12";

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
		<div className={SHELL}>
			<Card>
				<CardHeader>
					<CardTitle>{title}</CardTitle>
					<CardDescription>{text}</CardDescription>
				</CardHeader>
				{children && <CardContent>{children}</CardContent>}
			</Card>
		</div>
	);
}

/** A quiet link under the action of a notice. */
export const NOTICE_LINK =
	"font-medium text-foreground underline underline-offset-2 hover:no-underline";
