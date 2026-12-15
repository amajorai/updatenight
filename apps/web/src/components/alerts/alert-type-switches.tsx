"use client";

import {
	ALERT_TYPE_LABELS,
	type AlertType,
	type AlertTypeChoice,
} from "@updatenight/types/alerts";
import { Switch } from "@updatenight/ui/components/switch";
import { useId } from "react";

/**
 * One switch per kind of alert the server sends, for one channel. A switch
 * changes at once; the channel's section saves it and shows the answer.
 */
export function AlertTypeSwitches({
	disabled,
	onChange,
	types,
	value,
}: {
	disabled: boolean;
	onChange: (type: AlertType, on: boolean) => void;
	types: AlertType[];
	value: AlertTypeChoice;
}) {
	const id = useId();
	return (
		<ul className="mt-3 divide-y divide-border rounded-xl bg-background px-4">
			{types.map((type) => (
				<li className="flex items-center justify-between gap-4 py-3" key={type}>
					<span className="text-[14px] text-foreground" id={`${id}-${type}`}>
						{ALERT_TYPE_LABELS[type]}
					</span>
					<Switch
						aria-labelledby={`${id}-${type}`}
						checked={value[type]}
						disabled={disabled}
						onCheckedChange={(on) => onChange(type, on)}
					/>
				</li>
			))}
		</ul>
	);
}
