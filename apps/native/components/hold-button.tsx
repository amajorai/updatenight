import { type ComponentProps, useState } from "react";
import { type GestureResponderEvent, Pressable } from "react-native";

import { createPressWatch, HOLD_MS, type Point } from "@/lib/hold-press";

function placeOf({ nativeEvent }: GestureResponderEvent): Point {
	return { x: nativeEvent.pageX, y: nativeEvent.pageY };
}

/**
 * A button with a second use: a tap does one thing, a finger that stays does
 * another. A finger that moves does nothing.
 */
export function HoldButton({
	holdLabel,
	onHold,
	onPress,
	...rest
}: Omit<
	ComponentProps<typeof Pressable>,
	| "accessibilityActions"
	| "delayLongPress"
	| "onAccessibilityAction"
	| "onLongPress"
	| "onPress"
	| "onPressIn"
	| "onTouchMove"
> & {
	/** What holding does, for screen readers. */
	holdLabel: string;
	/** Left out when holding does nothing. */
	onHold?: () => void;
	onPress: () => void;
}) {
	const [watch] = useState(createPressWatch);
	return (
		<Pressable
			accessibilityActions={
				onHold ? [{ label: holdLabel, name: "longpress" }] : undefined
			}
			accessibilityRole="button"
			delayLongPress={HOLD_MS}
			onAccessibilityAction={({ nativeEvent }) => {
				if (nativeEvent.actionName === "longpress") {
					onHold?.();
				}
			}}
			onLongPress={onHold}
			onPress={(event) => {
				if (watch.end(placeOf(event))) {
					onPress();
				}
			}}
			onPressIn={(event) => watch.start(placeOf(event))}
			onTouchMove={(event) => watch.move(placeOf(event))}
			{...rest}
		/>
	);
}
