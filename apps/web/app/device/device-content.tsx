"use client";

import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { cn } from "@updatenight/ui/lib/utils";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PageHeader } from "@/src/components/page-header";
import { PAGE_FRAME } from "@/src/components/page-shell";
import { authClient } from "@/src/lib/auth-client";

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
				setError(resp.error.message ?? "Invalid or expired code");
				return;
			}
			router.push(`/device/approve?user_code=${encodeURIComponent(formatted)}`);
		} catch {
			setError("Invalid or expired code");
		} finally {
			setLoading(false);
		}
	}

	return (
		<div
			className={cn(PAGE_FRAME, "flex h-full items-center justify-center py-6")}
		>
			<div className="w-full max-w-md">
				<div className="mb-6">
					<PageHeader
						subtitle="Enter the code shown in your terminal"
						title="Device Authorization"
					/>
				</div>
				<form className="space-y-3" onSubmit={handleSubmit}>
					<div className="space-y-1">
						<Input
							className="text-center font-mono uppercase tracking-widest"
							inputSize="xl"
							maxLength={12}
							onChange={(e) => setCode(e.target.value)}
							placeholder="ABCD-1234"
							required
							type="text"
							value={code}
						/>
						{error && <p className="text-red-500 text-xs">{error}</p>}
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
