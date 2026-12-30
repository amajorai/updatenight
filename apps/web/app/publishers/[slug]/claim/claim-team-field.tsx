import { Button } from "@updatenight/ui/components/button";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";
import type { ClaimTeam } from "./claim-teams";

/** The team that claims the page: a list, or why there is none. */
export function ClaimTeamField({
	disabled,
	loading,
	onChange,
	onRetry,
	teams,
	value,
}: {
	disabled: boolean;
	loading: boolean;
	onChange: (teamId: string) => void;
	onRetry: () => void;
	/** Null when the teams could not be read. */
	teams: ClaimTeam[] | null;
	value: string;
}) {
	if (loading) {
		return (
			<ContentSkeleton label="Loading your publisher teams">
				<div className="h-9 w-full rounded-3xl bg-frame" />
			</ContentSkeleton>
		);
	}
	if (!teams) {
		return (
			<div className="flex flex-wrap items-center gap-3" role="alert">
				<p className="text-destructive text-sm">
					We could not load your publisher teams.
				</p>
				<Button onClick={onRetry} size="sm" type="button" variant="outline">
					Try again
				</Button>
			</div>
		);
	}
	if (teams.length === 0) {
		return (
			<p className="text-foreground/60 text-sm">
				You don&apos;t have a publisher team yet.{" "}
				<a
					className="text-foreground underline underline-offset-2"
					href="/settings/organizations"
				>
					Create one first.
				</a>
			</p>
		);
	}
	return (
		<NativeSelect
			className="w-full"
			disabled={disabled}
			id="org-select"
			onChange={(e) => onChange(e.target.value)}
			value={value}
		>
			{teams.map((team) => (
				<NativeSelectOption key={team.id} value={team.id}>
					{team.name}
				</NativeSelectOption>
			))}
		</NativeSelect>
	);
}
