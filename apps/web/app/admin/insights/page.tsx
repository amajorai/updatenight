import {
	AdminPage,
	AdminPageHeader,
} from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { staffInsightsPath, typedHandle } from "@/src/lib/insight-paths";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";

export const metadata: Metadata = { title: "Admin - Insights" };

/** Staff type a handle and get the Insights page of that member. */
export default async function AdminInsightsPage({
	searchParams,
}: {
	searchParams: Promise<{ handle?: string | string[] }>;
}) {
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const handle = typedHandle((await searchParams).handle);
	if (handle) {
		redirect(staffInsightsPath(handle));
	}
	return (
		<AdminPage>
			<AdminPageHeader
				subtitle="Open the Insights page of a member. These numbers are private."
				title="Insights"
			/>
			<form
				action="/admin/insights"
				className="mt-8 flex max-w-md flex-wrap items-end gap-3"
			>
				<div className="min-w-0 flex-1">
					<Label htmlFor="insights-handle">Handle</Label>
					<Input
						autoCapitalize="none"
						autoComplete="off"
						className="mt-2"
						id="insights-handle"
						maxLength={60}
						name="handle"
						placeholder="@handle"
						required
						spellCheck={false}
					/>
				</div>
				<Button type="submit">Open</Button>
			</form>
		</AdminPage>
	);
}
