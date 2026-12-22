import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@updatenight/ui/components/alert";
import { buttonVariants } from "@updatenight/ui/components/button";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import Link from "next/link";
import { TWO_STEP_ADMIN_SETUP_HREF } from "./two-step-paths";

/** Tells staff without a second step until when the admin pages stay open. */
export function TwoStepNotice({ enforceAt }: { enforceAt: string | null }) {
	return (
		<Alert className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
			<div className="min-w-0 flex-1 basis-64 space-y-0.5">
				<AlertTitle>Set up two-step sign-in</AlertTitle>
				<AlertDescription>
					{enforceAt ? (
						<>
							From <LocalTime format="dateTime" value={enforceAt} /> the admin
							pages only open with an authenticator app or a passkey.
						</>
					) : (
						"The admin pages will only open with an authenticator app or a passkey."
					)}
				</AlertDescription>
			</div>
			<Link
				className={buttonVariants({ size: "sm" })}
				href={TWO_STEP_ADMIN_SETUP_HREF}
			>
				Set it up
			</Link>
		</Alert>
	);
}
