import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "heroui-native";

/** What follows a finished sign-in: fresh data, a short note, then `onDone`. */
export function useSignedIn(onDone: () => void): (label: string) => void {
	const queryClient = useQueryClient();
	const { toast } = useToast();
	return (label) => {
		// Likes, saves and the profile now belong to this person. Only after
		// the answer: before it the phone has not stored the session yet.
		queryClient.resetQueries();
		toast.show({ variant: "success", label });
		onDone();
	};
}
