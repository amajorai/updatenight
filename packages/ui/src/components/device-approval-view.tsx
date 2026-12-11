import { Button } from "@updatenight/ui/components/button";
import type { DeviceRequest } from "@updatenight/ui/lib/device-approval";
import { PAGE_FRAME } from "@updatenight/ui/lib/site-nav";
import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";

/**
 * The device approval page: the code, the app that asks and its scope, and
 * Approve and Deny. Approve stays disabled until the request has loaded and
 * named a known app. Each app passes its own page header and the state of
 * useDeviceApproval.
 */
export function DeviceApprovalView({
	actionError,
	header,
	onApprove,
	onDeny,
	processing,
	request,
	userCode,
}: {
	actionError: string | null;
	header: ReactNode;
	onApprove: () => void;
	onDeny: () => void;
	processing: boolean;
	request: DeviceRequest;
	userCode: string;
}) {
	const canApprove = request.state === "ready" && !processing;
	const canDeny =
		(request.state === "ready" ||
			(request.state === "refused" && request.canDeny)) &&
		!processing;
	const message =
		actionError ?? (request.state === "refused" ? request.message : null);

	return (
		<div
			className={cn(PAGE_FRAME, "flex h-full items-center justify-center py-6")}
		>
			<div className="w-full max-w-md">
				<div className="mb-6">{header}</div>
				<div className="mb-6">
					<p className="text-center font-bold font-mono text-lg tracking-widest">
						{userCode}
					</p>
				</div>
				<div className="mb-6 space-y-1 text-center text-sm">
					{request.state === "loading" ? (
						<p className="text-muted-foreground">Checking the request...</p>
					) : null}
					{request.state === "ready" ? (
						<>
							<p data-testid="device-client">
								Requested by{" "}
								<span className="font-medium">{request.clientName}</span>
							</p>
							<p className="text-muted-foreground" data-testid="device-scope">
								Scope: {request.scope || "none named"}. Approving signs this app
								in to your account.
							</p>
						</>
					) : null}
					<p className="text-muted-foreground">
						Only approve a sign-in you started yourself.
					</p>
				</div>
				{message ? (
					<p
						className="mb-3 text-center text-red-500 text-xs"
						data-testid="device-error"
						role="alert"
					>
						{message}
					</p>
				) : null}
				<div className="flex gap-3">
					<Button
						className="flex-1"
						disabled={!canDeny}
						onClick={onDeny}
						size="xl"
						type="button"
						variant="outline"
					>
						Deny
					</Button>
					<Button
						className="flex-1"
						disabled={!canApprove}
						onClick={onApprove}
						size="xl"
						type="button"
					>
						{processing ? "Authorizing..." : "Approve"}
					</Button>
				</div>
			</div>
		</div>
	);
}
