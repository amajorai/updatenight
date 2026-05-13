interface LogoProps {
	className?: string;
	size?: number;
}

export function Logo({ size = 32, className }: LogoProps) {
	return (
		<svg
			aria-label="Update Night"
			className={className}
			fill="none"
			height={size}
			role="img"
			viewBox="0 0 32 32"
			width={size}
			xmlns="http://www.w3.org/2000/svg"
		>
			{/* Crescent moon */}
			<path
				d="M16 4C9.373 4 4 9.373 4 16C4 22.627 9.373 28 16 28C19.5 28 22.673 26.52 24.9 24.14C23.8 24.38 22.65 24.5 21.5 24.5C15.149 24.5 10 19.351 10 13C10 9.96 11.176 7.2 13.1 5.13C13.5 4.79 14.745 4 16 4Z"
				fill="#F5C518"
			/>
			{/* Up arrow */}
			<path
				d="M22 18L22 10M22 10L18 14M22 10L26 14"
				stroke="#F5C518"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="2"
			/>
		</svg>
	);
}

export function LogoWordmark({
	height = 24,
	className,
}: {
	height?: number;
	className?: string;
}) {
	return (
		<span
			className={`inline-flex items-center gap-2 font-medium text-foreground ${className ?? ""}`}
			style={{ fontSize: height * 0.7 }}
		>
			<Logo size={height} />
			Update Night
		</span>
	);
}
