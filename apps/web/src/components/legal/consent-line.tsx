import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { PRIVACY_PATH, TERMS_PATH } from "./legal-meta";

const LINK =
	"underline underline-offset-2 hover:text-foreground hover:no-underline";

/** The line under a sign-up form that points at the terms and the policy. */
export function ConsentLine({
	action,
	className,
	short = false,
}: {
	/** What the visitor does, as in "By creating an account". */
	action: string;
	className?: string;
	/** Keeps the line on one row in a narrow card. */
	short?: boolean;
}) {
	return (
		<p
			className={cn("text-[12.5px] text-foreground/60 leading-snug", className)}
		>
			By {action}, you agree to our{" "}
			<Link className={LINK} href={TERMS_PATH}>
				{short ? "Terms" : "Terms of Service"}
			</Link>{" "}
			and{" "}
			<Link className={LINK} href={PRIVACY_PATH}>
				Privacy Policy
			</Link>
			.
		</p>
	);
}
