import { Ionicons } from "@expo/vector-icons";
import { useThemeColor } from "heroui-native";
import { Pressable, Share } from "react-native";

import { SITE_URL } from "@/lib/site";

/** Opens the phone's share sheet with a page of Update Night. */
export function sharePage(path: string, title: string) {
	const url = `${SITE_URL}${path}`;
	Share.share({ message: `${title}\n${url}`, url, title }).catch(() => {
		// The person closed the share sheet.
	});
}

export function ShareButton({ path, title }: { path: string; title: string }) {
	const muted = useThemeColor("muted");
	return (
		<Pressable
			accessibilityLabel="Share"
			accessibilityRole="button"
			className="flex-row items-center gap-1.5 py-1 pr-2"
			hitSlop={8}
			onPress={() => sharePage(path, title)}
		>
			<Ionicons color={muted} name="share-outline" size={18} />
		</Pressable>
	);
}
