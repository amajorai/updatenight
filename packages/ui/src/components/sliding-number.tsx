"use client";

import {
	type MotionValue,
	motion,
	motionValue,
	useSpring,
	useTransform,
} from "motion/react";
import { useEffect, useId } from "react";
import useMeasure from "react-use-measure";

const TRANSITION = {
	type: "spring" as const,
	stiffness: 120,
	damping: 20,
	mass: 0.8,
};

function DigitSpan({ mv, digit }: { mv: MotionValue<number>; digit: number }) {
	const uniqueId = useId();
	const [ref, bounds] = useMeasure();

	const y = useTransform(mv, (latest) => {
		if (!bounds.height) {
			return 0;
		}
		const placeValue = latest % 10;
		const offset = (10 + digit - placeValue) % 10;
		let memo = offset * bounds.height;
		if (offset > 5) {
			memo -= 10 * bounds.height;
		}
		return memo;
	});

	if (!bounds.height) {
		return (
			<span className="invisible absolute" ref={ref}>
				{digit}
			</span>
		);
	}

	return (
		<motion.span
			className="absolute inset-0 flex items-center justify-center"
			layoutId={`${uniqueId}-${digit}`}
			ref={ref}
			style={{ y }}
			transition={TRANSITION}
		>
			{digit}
		</motion.span>
	);
}

function Digit({ value, place }: { value: number; place: number }) {
	const valueRoundedToPlace = Math.floor(value / place) % 10;
	const initial = motionValue(0);
	const animatedValue = useSpring(initial, TRANSITION);

	useEffect(() => {
		animatedValue.set(valueRoundedToPlace);
	}, [animatedValue, valueRoundedToPlace]);

	return (
		<div className="relative inline-block w-[1ch] overflow-y-clip overflow-x-visible tabular-nums leading-none">
			<div className="invisible">0</div>
			{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
				<DigitSpan digit={d} key={d} mv={animatedValue} />
			))}
		</div>
	);
}

interface SlidingNumberProps {
	className?: string;
	decimalSeparator?: string;
	padStart?: boolean;
	value: number;
}

export function SlidingNumber({
	value,
	padStart = false,
	decimalSeparator = ".",
	className,
}: SlidingNumberProps) {
	const absValue = Math.abs(value);
	const [integerPart = "0", decimalPart] = absValue.toString().split(".");
	const integerValue = Number.parseInt(integerPart, 10);
	const paddedInteger =
		padStart && integerValue < 10 ? `0${integerPart}` : integerPart;
	const integerDigits = paddedInteger.split("");
	const integerPlaces = integerDigits.map(
		(_, i) => 10 ** (integerDigits.length - i - 1)
	);

	return (
		<div className={`flex items-center ${className ?? ""}`}>
			{value < 0 && "-"}
			{integerDigits.map((_, index) => (
				<Digit
					key={`pos-${integerPlaces[index]}`}
					place={integerPlaces[index] ?? 1}
					value={integerValue}
				/>
			))}
			{decimalPart && (
				<>
					<span>{decimalSeparator}</span>
					{decimalPart.split("").map((_, index) => {
						const place = 10 ** (decimalPart.length - index - 1);
						return (
							<Digit
								key={`decimal-${place}`}
								place={place}
								value={Number.parseInt(decimalPart, 10)}
							/>
						);
					})}
				</>
			)}
		</div>
	);
}
