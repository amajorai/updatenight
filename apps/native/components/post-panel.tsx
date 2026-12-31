import { Modal, Text } from "react-native";

import { BottomSheet } from "@/components/bottom-sheet";
import { EmojiPicker } from "@/components/emoji-picker";
import { ReactionPeople } from "@/components/reaction-people";
import { ReactionTray } from "@/components/reaction-tray";
import { SwitchRow } from "@/components/ui";
import type { CommunityPost } from "@/lib/community-api";
import { errorWords } from "@/lib/error-words";
import type { Anchor } from "@/lib/tray-place";
import { useAllowReactions } from "@/lib/use-post-reactions";

/** What is open over a post. */
export type Panel =
	| { anchor: Anchor; kind: "tray" }
	| { kind: "options" }
	| { emoji?: string; kind: "people" }
	| { kind: "picker" };

/** What the author can change on their own post. */
function PostOptions({ post }: { post: CommunityPost }) {
	const save = useAllowReactions(post.id);
	return (
		<>
			<SwitchRow
				busy={save.isPending}
				label="Allow reactions"
				on={save.isPending ? save.variables : post.reactions !== undefined}
				onChange={(allow) => save.mutate(allow)}
			/>
			{save.isError ? (
				<Text className="px-4 pb-3 text-danger text-sm">
					{errorWords(save.error)}
				</Text>
			) : null}
		</>
	);
}

/**
 * Everything that opens over a post, in one Modal: iOS cannot open a second
 * one while the first goes away.
 */
export function PostPanel({
	liked,
	onChange,
	onChoose,
	panel,
	post,
}: {
	liked: boolean;
	onChange: (panel: Panel | null) => void;
	/** Adds an emoji, or takes it back; the heart is the like. */
	onChoose: (emoji: string, on: boolean) => void;
	panel: Panel;
	post: CommunityPost;
}) {
	const close = () => onChange(null);
	return (
		<Modal
			animationType="fade"
			navigationBarTranslucent
			onRequestClose={close}
			statusBarTranslucent
			transparent
			visible
		>
			{panel.kind === "tray" ? (
				<ReactionTray
					anchor={panel.anchor}
					liked={liked}
					onChoose={onChoose}
					onClose={close}
					onMore={() => onChange({ kind: "picker" })}
					reactions={post.reactions ?? []}
				/>
			) : null}
			{panel.kind === "picker" ? (
				<BottomSheet onClose={close} tall title="Add reaction">
					<EmojiPicker onPick={(emoji) => onChoose(emoji, true)} />
				</BottomSheet>
			) : null}
			{panel.kind === "people" ? (
				<BottomSheet onClose={close} tall title="Reactions">
					<ReactionPeople first={panel.emoji} postId={post.id} />
				</BottomSheet>
			) : null}
			{panel.kind === "options" ? (
				<BottomSheet onClose={close} title="Your post">
					<PostOptions post={post} />
				</BottomSheet>
			) : null}
		</Modal>
	);
}
