"use client";

import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { CENTERED_PAGE_FRAME } from "@updatenight/ui/lib/site-nav";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BarePageHeader } from "@/src/components/bare-page-header";
import { authClient } from "@/src/lib/auth-client";
import { connectionMessage } from "@/src/lib/offline/online";

const NOT_CHECKED = "Could not check the code. Try again.";
const HTTP_SERVER_ERROR = 500;

export function DeviceContent() {
	const router = useRouter();
	const searchParams = useSearchParams();
	const initialCode = searchParams.get("user_code") ?? "";
	const [code, setCode] = useState(initialCode);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const session = authClient.useSession();

	useEffect(() => {
		if (!(session.isPending || session.data?.user) && initialCode) {
			router.push(
				`/login?redirect=${encodeURIComponent(`/device?user_code=${initialCode.trim().replace(/-/g, "").toUpperCase()}`)}`
			);
		}
	}, [session.isPending, session.data, initialCode, router]);

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		setError(null);

		const formatted = code.trim().replace(/-/g, "").toUpperCase();

		setLoading(true);
		try {
			// biome-ignore lint/suspicious/noExplicitAny: better-auth device plugin lacks type export
			const resp = await (authClient as any).device({
				query: { user_code: formatted },
			});
			if (resp?.error) {
				setError(
					resp.error.status >= HTTP_SERVER_ERROR
						? NOT_CHECKED
						: (resp.error.message ?? "Invalid or expired code")
				);
				return;
			}
			router.push(`/device/approve?user_code=${encodeURIComponent(formatted)}`);
		} catch {
			setError(connectionMessage(NOT_CHECKED));
		} finally {
			setLoading(false);
		}
	}

	return (
		<div className={CENTERED_PAGE_FRAME}>
			<div className="w-full max-w-md">
				<div className="mb-6">
					<BarePageHeader
						subtitle="Enter the code shown in your terminal"
						title="Connect a device"
					/>
				</div>
				<form className="space-y-3" onSubmit={handleSubmit}>
					<div className="space-y-1">
						<Input
							aria-describedby={error ? "device-code-error" : undefined}
							aria-invalid={error ? true : undefined}
							aria-label="Code from your terminal"
							autoComplete="off"
							className="text-center uppercase tabular-nums tracking-widest"
							inputSize="xl"
							maxLength={12}
							onChange={(e) => setCode(e.target.value)}
							placeholder="ABCD-1234"
							required
							type="text"
							value={code}
						/>
						{error && (
							<p
								className="text-destructive text-xs"
								id="device-code-error"
								role="alert"
							>
								{error}
							</p>
						)}
					</div>
					<Button
						className="w-full"
						disabled={loading || !code.trim()}
						size="xl"
						type="submit"
					>
						{loading ? "Verifying..." : "Continue"}
					</Button>
				</form>
			</div>
		</div>
	);
}
