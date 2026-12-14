import type { ReactNode, SVGProps } from "react";

// The icons of the row under a post, a reply or a story: like, reply and
// share. A heart, a circle and a paper plane fill a square very differently,
// so three stock icons of one size look like three sizes. These are drawn to
// one height instead (19 of 24, the heart a little wider, as a heart is), on
// one centre line, with one line weight. The plane is moved down and left,
// because its weight sits in its top right corner.

type IconProps = Omit<SVGProps<SVGSVGElement>, "children">;

function ActionIcon({
	children,
	...props
}: IconProps & { children: ReactNode }) {
	return (
		<svg
			aria-hidden="true"
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth={1.8}
			viewBox="0 0 24 24"
			xmlns="http://www.w3.org/2000/svg"
			{...props}
		>
			{children}
		</svg>
	);
}

/** Like. Pass `fill="currentColor"` for a heart that is on. */
export function HeartIcon(props: IconProps) {
	return (
		<ActionIcon {...props}>
			<path d="M1.5 9A5.78 6.05 0 0 1 11.57 4.96A.59.62 0 0 0 12.43 4.96A5.76 6.04 0 0 1 22.5 9C22.5 11.52 20.93 13.4 19.35 15.05L13.58 20.89A2.1 2.2 0 0 1 10.43 20.92L4.65 15.05C3.07 13.4 1.5 11.53 1.5 9" />
		</ActionIcon>
	);
}

/** Reply: the speech bubble. */
export function ReplyIcon(props: IconProps) {
	return (
		<ActionIcon {...props}>
			<path d="M3.44 16.12A1.9 1.9 0 0 1 3.53 17.23L2.52 20.36A.95.95 0 0 0 3.69 21.47L6.94 20.52A1.9 1.9 0 0 1 7.98 20.61A9.5 9.5 0 1 0 3.44 16.12" />
		</ActionIcon>
	);
}

/** Share: the paper plane, its outline only. No fold line through the middle. */
export function ShareIcon(props: IconProps) {
	return (
		<ActionIcon {...props}>
			<path d="M13.96 21.7A.48.48 0 0 0 14.87 21.67L21.17 3.24A.48.48 0 0 0 20.56 2.63L2.13 8.93A.48.48 0 0 0 2.1 9.84L9.8 12.92A1.94 1.94 0 0 1 10.88 14Z" />
		</ActionIcon>
	);
}
