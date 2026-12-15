import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type Href, router } from "expo-router";
import { Button, useThemeColor, useToast } from "heroui-native";

import { authClient } from "@/lib/auth-client";
import { isEntrySaved, saveEntry, unsaveEntry } from "@/lib/library-api";

/** Save an entry to the library, or take it out. Signed out, it opens sign in. */
export function SaveButton({ entryId }: { entryId: string }) {
	const queryClient = useQueryClient();
	const { toast } = useToast();
	const { data: session } = authClient.useSession();
	const userId = session?.user?.id;
	const savedKey = ["saved", userId, entryId];
	const onColor = useThemeColor("accent-foreground");
	const offColor = useThemeColor("foreground");

	const saved = useQuery({
		queryKey: savedKey,
		queryFn: () => isEntrySaved(entryId),
		enabled: Boolean(userId),
	});

	const toggle = useMutation({
		mutationFn: async (next: boolean) => {
			if (next) {
				await saveEntry(entryId);
			} else {
				await unsaveEntry(entryId);
			}
			return next;
		},
		onMutate: (next) => {
			queryClient.setQueryData(savedKey, next);
		},
		onSuccess: (next) => {
			toast.show({
				variant: "success",
				label: next ? "Saved to your library" : "Removed from your library",
			});
		},
		onError: (error, next) => {
			queryClient.setQueryData(savedKey, !next);
			toast.show({
				variant: "danger",
				label: error instanceof Error ? error.message : "Could not save.",
			});
		},
		onSettled: () => {
			queryClient.invalidateQueries({ queryKey: ["library"] });
		},
	});

	const isSaved = saved.data === true;
	return (
		<Button
			accessibilityState={{ selected: isSaved }}
			className="flex-1 rounded-lg"
			isDisabled={Boolean(userId) && (saved.isPending || toggle.isPending)}
			onPress={() => {
				if (!userId) {
					router.push("/sign-in" as Href);
					return;
				}
				toggle.mutate(!isSaved);
			}}
			variant={isSaved ? "primary" : "outline"}
		>
			<Ionicons
				color={isSaved ? onColor : offColor}
				name={isSaved ? "bookmark" : "bookmark-outline"}
				size={18}
			/>
			<Button.Label>{isSaved ? "Saved" : "Save"}</Button.Label>
		</Button>
	);
}
