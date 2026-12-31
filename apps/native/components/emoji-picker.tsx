import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import {
	type EmojiGroup,
	loadEmojiGroups,
	searchEmoji,
	SKIN_TONES,
	withSkinTone,
} from "@updatenight/types/emoji";
import { cn, SearchField, Spinner, useThemeColor } from "heroui-native";
import { memo, type ReactNode, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, View } from "react-native";

import {
	emojiColumns,
	emojiGrid,
	foundGrid,
	type GridRow,
	RECENT_ID,
} from "@/lib/emoji-grid";
import {
	type KeptEmoji,
	keepRecentEmoji,
	keepSkinTone,
	readKeptEmoji,
} from "@/lib/emoji-store";

const HAND = { emoji: "✋", toned: true };
const MAX_WORDS = 60;

/** A button of the top rows of the picker. */
function TopButton({
	children,
	label,
	onPress,
	selected,
}: {
	children: ReactNode;
	label: string;
	onPress: () => void;
	selected?: boolean;
}) {
	return (
		<Pressable
			accessibilityLabel={label}
			accessibilityRole="button"
			accessibilityState={{ selected }}
			className={cn(
				"size-11 items-center justify-center rounded-lg active:bg-surface-secondary",
				selected && "bg-surface-secondary",
			)}
			onPress={onPress}
		>
			{typeof children === "string" ? (
				<Text allowFontScaling={false} className="text-xl">
					{children}
				</Text>
			) : (
				children
			)}
		</Pressable>
	);
}

/** One line of the list: a title, or emoji next to each other. */
const Line = memo(function Line({
	onPick,
	row,
	size,
}: {
	onPick: (emoji: string) => void;
	row: GridRow;
	size: number;
}) {
	if (row.title) {
		return (
			<View className="justify-end px-2 pb-1" style={{ height: row.height }}>
				<Text
					accessibilityRole="header"
					className="font-medium text-muted text-xs"
					maxFontSizeMultiplier={1.4}
				>
					{row.title}
				</Text>
			</View>
		);
	}
	return (
		<View className="flex-row" style={{ height: row.height }}>
			{row.emojis.map(({ emoji, name }) => (
				<Pressable
					accessibilityLabel={name}
					accessibilityRole="button"
					className="items-center justify-center rounded-lg active:bg-surface-secondary"
					key={emoji}
					onPress={() => onPick(emoji)}
					style={{ height: row.height, width: size }}
				>
					<Text allowFontScaling={false} className="text-[26px]">
						{emoji}
					</Text>
				</Pressable>
			))}
		</View>
	);
});

function Picker({
	groups,
	kept,
	onPick,
}: {
	groups: EmojiGroup[];
	kept: KeptEmoji;
	onPick: (emoji: string) => void;
}) {
	const muted = useThemeColor("muted");
	const list = useRef<FlatList<GridRow>>(null);
	const [width, setWidth] = useState(0);
	const [words, setWords] = useState("");
	const [tone, setTone] = useState(kept.tone);
	const [choosingTone, setChoosingTone] = useState(false);

	const columns = emojiColumns(width);
	const searching = words.trim().length > 0;
	const all = emojiGrid({ columns, groups, recent: kept.recent, tone });
	const rows = searching
		? foundGrid(searchEmoji(groups, words), columns, tone)
		: all.rows;

	const search = (next: string) => {
		list.current?.scrollToOffset({ animated: false, offset: 0 });
		setWords(next);
	};
	const jumpTo = (id: string) =>
		list.current?.scrollToIndex({ animated: false, index: all.starts[id] ?? 0 });

	return (
		<View className="flex-1">
			<View className="flex-row items-center gap-1 pr-2 pl-4">
				<View className="flex-1">
					<SearchField onChange={search} value={words}>
						<SearchField.Group>
							<SearchField.SearchIcon />
							<SearchField.Input
								accessibilityLabel="Search emoji"
								autoCapitalize="none"
								autoCorrect={false}
								maxLength={MAX_WORDS}
								placeholder="Search emoji"
								returnKeyType="search"
							/>
							<SearchField.ClearButton />
						</SearchField.Group>
					</SearchField>
				</View>
				<TopButton
					label="Skin tone"
					onPress={() => setChoosingTone(!choosingTone)}
					selected={choosingTone}
				>
					{withSkinTone(HAND, tone)}
				</TopButton>
			</View>
			{choosingTone ? (
				<View className="flex-row justify-center py-1">
					{SKIN_TONES.map(({ id, label }) => (
						<TopButton
							key={label}
							label={label}
							onPress={() => {
								setTone(id);
								setChoosingTone(false);
								keepSkinTone(id);
							}}
							selected={id === tone}
						>
							{withSkinTone(HAND, id)}
						</TopButton>
					))}
				</View>
			) : null}
			{searching || choosingTone ? null : (
				<ScrollView
					className="grow-0 py-1"
					contentContainerClassName="px-2"
					horizontal
					keyboardShouldPersistTaps="handled"
					showsHorizontalScrollIndicator={false}
				>
					{kept.recent.length > 0 ? (
						<TopButton label="Recently used" onPress={() => jumpTo(RECENT_ID)}>
							<Ionicons color={muted} name="time-outline" size={22} />
						</TopButton>
					) : null}
					{groups.map(({ emojis, id, label }) => (
						<TopButton key={id} label={label} onPress={() => jumpTo(id)}>
							{emojis[0]?.emoji ?? label}
						</TopButton>
					))}
				</ScrollView>
			)}
			<View
				className="mx-2 flex-1"
				onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
			>
				{width > 0 ? (
					<FlatList
						ListEmptyComponent={
							<Text className="px-2 py-4 text-muted text-sm">
								No emoji found.
							</Text>
						}
						data={rows}
						getItemLayout={(_data, index) => ({
							index,
							length: rows[index]?.height ?? 0,
							offset: rows[index]?.top ?? 0,
						})}
						keyboardShouldPersistTaps="handled"
						keyExtractor={(row) => row.key}
						ref={list}
						renderItem={({ item }) => (
							<Line onPick={onPick} row={item} size={width / columns} />
						)}
					/>
				) : null}
			</View>
		</View>
	);
}

/**
 * Every emoji by group, with a search, the recently used ones and the skin
 * tone. The list loads when the picker opens.
 */
export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
	const query = useQuery({
		// Asked again each time it opens: the recently used ones change.
		gcTime: 0,
		// It is all on the phone, so it also works without a connection.
		networkMode: "always",
		queryFn: async () => {
			const [groups, kept] = await Promise.all([
				loadEmojiGroups(),
				readKeptEmoji(),
			]);
			return { groups, kept };
		},
		queryKey: ["emoji-picker"],
		staleTime: Number.POSITIVE_INFINITY,
	});
	if (query.isPending) {
		return (
			<View className="items-center py-6">
				<Spinner size="sm" />
			</View>
		);
	}
	if (query.isError) {
		return (
			<Pressable
				accessibilityRole="button"
				className="px-4 py-4"
				onPress={() => query.refetch()}
			>
				<Text className="text-muted text-sm">
					Could not load the emoji. Tap to try again.
				</Text>
			</Pressable>
		);
	}
	return (
		<Picker
			groups={query.data.groups}
			kept={query.data.kept}
			onPick={(emoji) => {
				keepRecentEmoji(emoji);
				onPick(emoji);
			}}
		/>
	);
}
