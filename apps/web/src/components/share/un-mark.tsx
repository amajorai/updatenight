import type { SVGProps } from "react";
import { UPDATE_NIGHT_MARK_PATHS } from "./badge-svg";

/** The Update Night mark in the current text colour. */
export function UpdateNightMark(props: SVGProps<SVGSVGElement>) {
	return (
		<svg
			aria-hidden="true"
			fill="currentColor"
			viewBox="0 0 649 1024"
			{...props}
		>
			<path d={UPDATE_NIGHT_MARK_PATHS[0]} />
			<path d={UPDATE_NIGHT_MARK_PATHS[1]} />
		</svg>
	);
}
