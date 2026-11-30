import { Button } from "@updatenight/ui/components/button";

// ─── Types ───────────────────────────────────────────────────────────────────

export type TriggerResult = { jobId: string; total?: number; newUrls?: number };
export type BatchImportResult = { imported: number; skipped: number; errors: string[] };

export const IMPORT_PRESETS = [1, 10, 50, 100, 200] as const;

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function jobStatusVariant(status: string) {
	if (status === "done") return "secondary" as const;
	if (status === "running") return "default" as const;
	if (status === "failed") return "destructive" as const;
	return "outline" as const;
}

export function ImportCountSelect({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled: boolean }) {
	return (
		<div className="flex items-center gap-0.5">
			{IMPORT_PRESETS.map((n) => (
				<Button
					key={n}
					variant="ghost"
					size="xs"
					disabled={disabled}
					onClick={() => onChange(n)}
					className={`min-w-[28px] rounded-sm ${
						value === n
							? "bg-foreground/10 text-foreground hover:bg-foreground/10 hover:text-foreground"
							: "text-foreground/40"
					}`}
				>
					{n}
				</Button>
			))}
		</div>
	);
}

export function BatchImportFeedback({ result, error }: { result: BatchImportResult | null; error: string | null }) {
	if (!result && !error) return null;
	const failed = !!error;
	return (
		<div className={`rounded-md border p-2 text-xs ${failed ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-border bg-muted text-muted-foreground"}`}>
			{error && <p>{error}</p>}
			{result && (
				<span>
					{result.imported} imported
					{result.skipped > 0 && `, ${result.skipped} skipped`}
					{result.errors.length > 0 && <span className="text-destructive"> · {result.errors.length} error{result.errors.length > 1 ? "s" : ""}</span>}
				</span>
			)}
		</div>
	);
}
