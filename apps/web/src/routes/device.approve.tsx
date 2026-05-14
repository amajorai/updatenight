import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/device/approve")({
	validateSearch: z.object({ user_code: z.string() }),
	component: DeviceApprovePage,
});

function DeviceApprovePage() {
	const navigate = useNavigate();
	const { user_code } = useSearch({ from: "/device/approve" });
	const [processing, setProcessing] = useState(false);
	const session = authClient.useSession();

	useEffect(() => {
		if (!session.isPending && !session.data?.user) {
			window.location.href = `/login?redirect=${encodeURIComponent(`/device?user_code=${user_code}`)}`;
		}
	}, [session.isPending, session.data, user_code]);

	if (session.isPending || !session.data?.user) return null;

	async function handleApprove() {
		setProcessing(true);
		try {
			await authClient.device.approve({ userCode: user_code });
			navigate({ to: "/" });
		} finally {
			setProcessing(false);
		}
	}

	async function handleDeny() {
		setProcessing(true);
		try {
			await authClient.device.deny({ userCode: user_code });
			navigate({ to: "/" });
		} finally {
			setProcessing(false);
		}
	}

	return (
		<div className="flex min-h-screen items-center justify-center p-4">
			<div className="w-full max-w-sm space-y-6">
				<div className="space-y-2 text-center">
					<h1 className="text-2xl font-bold">Authorize Device</h1>
					<p className="text-muted-foreground text-sm">
						A device is requesting access to your Update Night account as{" "}
						<strong>{session.data.user.email}</strong>.
					</p>
					<p className="font-mono text-lg font-bold tracking-widest">{user_code}</p>
				</div>
				<div className="flex gap-3">
					<button
						type="button"
						onClick={handleDeny}
						disabled={processing}
						className="border-input bg-background hover:bg-accent flex-1 rounded-md border px-4 py-2 font-medium disabled:opacity-50"
					>
						Deny
					</button>
					<button
						type="button"
						onClick={handleApprove}
						disabled={processing}
						className="bg-primary text-primary-foreground hover:bg-primary/90 flex-1 rounded-md px-4 py-2 font-medium disabled:opacity-50"
					>
						{processing ? "Authorizing..." : "Approve"}
					</button>
				</div>
			</div>
		</div>
	);
}
