import { Ionicons } from "@expo/vector-icons";
import { type Href, router } from "expo-router";
import { Button, cn, Spinner, Switch, useThemeColor } from "heroui-native";
import { type ComponentProps, type ReactNode, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";

import { errorWords, isGone } from "@/lib/error-words";
import { initialOf } from "@/lib/format";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** A round picture for a person, maker or outlet; the first letter without one. */
export function Avatar({
	name,
	uri,
	size = 32,
	square = false,
}: {
	name: string;
	uri?: string | null;
	size?: number;
	square?: boolean;
}) {
	const [failedUri, setFailedUri] = useState<string | null>(null);
	const radius = square ? Math.round(size / 4) : size / 2;
	// React Native cannot draw SVG files: those fall back to the letter.
	const canShow =
		Boolean(uri) && uri !== failedUri && !uri?.toLowerCase().endsWith(".svg");
	if (canShow && uri) {
		return (
			<Image
				accessibilityIgnoresInvertColors
				className="bg-surface-secondary"
				onError={() => setFailedUri(uri)}
				source={{ uri }}
				style={{ width: size, height: size, borderRadius: radius }}
			/>
		);
	}
	return (
		<View
			className="items-center justify-center bg-surface-secondary"
			style={{ width: size, height: size, borderRadius: radius }}
		>
			<Text
				allowFontScaling={false}
				className="font-semibold text-foreground"
				style={{ fontSize: Math.round(size * 0.42) }}
			>
				{initialOf(name)}
			</Text>
		</View>
	);
}

/** A row of choices where one is on, like the web's tab lists. */
export function Segmented<T extends string>({
	options,
	value,
	onChange,
	label,
}: {
	options: readonly { value: T; label: string }[];
	value: T;
	onChange: (value: T) => void;
	label: string;
}) {
	return (
		<View
			accessibilityLabel={label}
			accessibilityRole="tablist"
			className="flex-row rounded-lg bg-surface-secondary p-1"
		>
			{options.map((option) => {
				const selected = option.value === value;
				return (
					<Pressable
						accessibilityRole="tab"
						accessibilityState={{ selected }}
						className={cn(
							"flex-1 items-center rounded-md px-3 py-1.5",
							selected && "bg-background",
						)}
						key={option.value}
						onPress={() => onChange(option.value)}
					>
						<Text
							className={cn(
								"font-medium text-sm",
								selected ? "text-foreground" : "text-muted",
							)}
						>
							{option.label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

/** A small label, like the web's badges. */
export function Badge({ children }: { children: string }) {
	return (
		<View className="rounded-md border border-border px-1.5 py-0.5">
			<Text className="font-medium text-[11px] text-muted">{children}</Text>
		</View>
	);
}

/** A whole-screen spinner while the first page loads. */
export function LoadingState() {
	return (
		<View className="flex-1 items-center justify-center bg-background py-16">
			<Spinner />
		</View>
	);
}

/** A calm message when a list is empty, with one way forward. */
export function EmptyState({
	icon,
	title,
	body,
	actionLabel,
	onAction,
}: {
	icon: IconName;
	title: string;
	body?: string;
	actionLabel?: string;
	onAction?: () => void;
}) {
	const muted = useThemeColor("muted");
	return (
		<View className="flex-1 items-center justify-center gap-2 px-8 py-16">
			<Ionicons color={muted} name={icon} size={36} />
			<Text className="text-center font-semibold text-base text-foreground">
				{title}
			</Text>
			{body ? (
				<Text className="text-center text-muted text-sm">{body}</Text>
			) : null}
			{actionLabel && onAction ? (
				<Button className="mt-3 rounded-lg" onPress={onAction} size="sm">
					<Button.Label>{actionLabel}</Button.Label>
				</Button>
			) : null}
		</View>
	);
}

/** What went wrong in plain words, with a way to try again. */
export function ErrorState({
	error,
	onRetry,
}: {
	error: unknown;
	onRetry: () => void;
}) {
	if (isGone(error)) {
		return (
			<EmptyState
				actionLabel="Go home"
				body="It was taken down, or the link is not right."
				icon="compass-outline"
				onAction={() => router.replace("/" as Href)}
				title="This is not here any more"
			/>
		);
	}
	return (
		<EmptyState
			actionLabel="Try again"
			body={errorWords(error)}
			icon="cloud-offline-outline"
			onAction={onRetry}
			title="Could not load this"
		/>
	);
}

/** Under a list: a spinner while its next page loads, or a way to try again. */
export function ListFooter({
	failed = false,
	loading,
	onRetry,
}: {
	failed?: boolean;
	loading: boolean;
	onRetry?: () => void;
}) {
	if (failed && !loading) {
		return (
			<Pressable
				accessibilityRole="button"
				className="items-center px-4 py-6"
				onPress={onRetry}
			>
				<Text className="text-muted text-sm">
					Could not load more. Tap to try again.
				</Text>
			</Pressable>
		);
	}
	if (!loading) {
		return <View className="h-6" />;
	}
	return (
		<View className="items-center py-6">
			<Spinner size="sm" />
		</View>
	);
}

/** A titled group of rows on a settings screen. */
export function Section({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<View className="mt-6">
			<Text className="px-4 pb-2 font-semibold text-muted text-xs uppercase tracking-wider">
				{title}
			</Text>
			<View className="border-border border-y bg-background">{children}</View>
		</View>
	);
}

/** A choice that is on or off, as one row. */
export function SwitchRow({
	label,
	on,
	busy,
	onChange,
}: {
	label: string;
	on: boolean;
	busy: boolean;
	onChange: (on: boolean) => void;
}) {
	return (
		<View className="flex-row items-center gap-3 px-4 py-3">
			<Text className="flex-1 text-[15px] text-foreground">{label}</Text>
			<Switch
				accessibilityLabel={label}
				isDisabled={busy}
				isSelected={on}
				onSelectedChange={onChange}
			/>
		</View>
	);
}

/** A thin line between list rows. */
export function RowSeparator() {
	return <View className="h-px bg-border" />;
}
