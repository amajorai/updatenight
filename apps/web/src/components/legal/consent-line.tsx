import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { PRIVACY_PATH, TERMS_PATH } from "./legal-meta";

const LINK =
	"underline underline-offset-2 hover:text-foreground hover:no-underline";

/** The line under a sign-up form that points at the terms and the policy. */
export function ConsentLine({
	action,
	className,
}: {
	/** What the visitor does, as in "By creating an account". */
	action: string;
	className?: string;
}) {
	return (
		<p
			className={cn("text-[12.5px] text-foreground/50 leading-snug", className)}
		>
			By {action}, you agree to our{" "}
			<Link className={LINK} href={TERMS_PATH}>
				Terms of Service
			</Link>{" "}
			and{" "}
			<Link className={LINK} href={PRIVACY_PATH}>
				Privacy Policy
			</Link>
			.
		</p>
	);
}
