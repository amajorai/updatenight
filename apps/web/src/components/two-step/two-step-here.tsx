"use client";

import type { TwoStepStatus } from "@updatenight/config/two-step";
import { usePathname, useSearchParams } from "next/navigation";
import { TwoStepSetup } from "./two-step-setup";

/** The set-up or the confirmation, leading on to the page it stands in for. */
export function TwoStepHere({ initial }: { initial: TwoStepStatus }) {
	const pathname = usePathname();
	const query = useSearchParams().toString();
	return (
		<TwoStepSetup
			initial={initial}
			next={query ? `${pathname}?${query}` : pathname}
		/>
	);
}
