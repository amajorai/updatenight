import {
	forwardRef,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import { Pressable, Text, View } from "react-native";
import { WebView } from "react-native-webview";

import { useAppTheme } from "@/contexts/app-theme-context";
import {
	CAPTCHA_WORDS,
	parseTurnstileMessage,
	TURNSTILE_PAGE_URL,
	turnstileHtml,
} from "@/lib/captcha";

export interface TurnstileHandle {
	/** Draws a fresh widget: each token works once. */
	reset: () => void;
}

/**
 * Cloudflare's "are you human" check, drawn in a small web view under
 * updatenight.com so the auth server accepts its token.
 */
export const Turnstile = forwardRef<
	TurnstileHandle,
	{ siteKey: string; onToken: (token: string | null) => void }
>(function Turnstile({ siteKey, onToken }, ref) {
	const { isDark } = useAppTheme();
	const [round, setRound] = useState(0);
	const [failed, setFailed] = useState(false);
	const onTokenRef = useRef(onToken);
	useEffect(() => {
		onTokenRef.current = onToken;
	});

	const reset = () => {
		onTokenRef.current(null);
		setFailed(false);
		setRound((value) => value + 1);
	};
	useImperativeHandle(ref, () => ({ reset }));

	const html = useMemo(
		() => turnstileHtml(siteKey, isDark ? "dark" : "light"),
		[siteKey, isDark],
	);

	return (
		<View>
			<View className="h-[68px] overflow-hidden rounded-lg">
				<WebView
					androidLayerType="hardware"
					javaScriptEnabled
					key={`${round}-${isDark ? "dark" : "light"}`}
					onError={() => {
						onTokenRef.current(null);
						setFailed(true);
					}}
					onMessage={(event) => {
						const message = parseTurnstileMessage(event.nativeEvent.data);
						if (!message) {
							return;
						}
						if (message.type === "token") {
							setFailed(false);
							onTokenRef.current(message.token);
						} else {
							onTokenRef.current(null);
							setFailed(message.type === "error");
						}
					}}
					originWhitelist={["*"]}
					scrollEnabled={false}
					setSupportMultipleWindows={false}
					source={{ html, baseUrl: TURNSTILE_PAGE_URL }}
					style={{ backgroundColor: "transparent" }}
				/>
			</View>
			{failed ? (
				<Pressable
					accessibilityRole="button"
					className="mt-1"
					hitSlop={8}
					onPress={reset}
				>
					<Text className="text-danger text-xs">
						{CAPTCHA_WORDS.failed}{" "}
						<Text className="font-medium underline">Try again</Text>
					</Text>
				</Pressable>
			) : null}
		</View>
	);
});
