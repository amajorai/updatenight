import { useToast } from "heroui-native";
import { useEffect, useState } from "react";

import { errorWords } from "@/lib/error-words";
import { useSignInFirst } from "@/lib/use-sign-in-first";

export interface LikeFields {
	count: number;
	liked: boolean;
	/** Saves what the person wants: liked, or not. */
	onToggle: (liked: boolean) => Promise<{ liked: boolean; likeCount: number }>;
}

export interface Like {
	count: number;
	liked: boolean;
	/** Likes, or takes the like back. Signed out, it opens sign in. */
	set: (liked: boolean) => Promise<void>;
}

/** A like that shows at once and settles on what the server answers. */
export function useLike({ count, liked, onToggle }: LikeFields): Like {
	const signInFirst = useSignInFirst();
	const { toast } = useToast();
	const [state, setState] = useState({ count, liked });
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		setState({ count, liked });
	}, [count, liked]);

	const set = async (next: boolean) => {
		if (!signInFirst() || busy || next === state.liked) {
			return;
		}
		const before = state;
		setBusy(true);
		setState({
			count: Math.max(0, before.count + (next ? 1 : -1)),
			liked: next,
		});
		try {
			const answer = await onToggle(next);
			setState({ count: answer.likeCount, liked: answer.liked });
		} catch (error) {
			setState(before);
			toast.show({
				variant: "danger",
				label: errorWords(error),
			});
		} finally {
			setBusy(false);
		}
	};

	return { ...state, set };
}
