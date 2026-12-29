import "@/polyfills";
import "@/global.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { HeroUINativeProvider, useThemeColor } from "heroui-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";

import { AppThemeProvider, useAppTheme } from "@/contexts/app-theme-context";
import { queryClient } from "@/lib/query-client";
import { usePushNotices } from "@/lib/use-push-notices";

export const unstable_settings = {
	initialRouteName: "(tabs)",
};

function StackLayout() {
	const { isDark } = useAppTheme();
	const background = useThemeColor("background");
	const foreground = useThemeColor("foreground");
	usePushNotices();
	return (
		<>
			<StatusBar style={isDark ? "light" : "dark"} />
			<Stack
				screenOptions={{
					contentStyle: { backgroundColor: background },
					headerBackButtonDisplayMode: "minimal",
					headerShadowVisible: false,
					headerStyle: { backgroundColor: background },
					headerTintColor: foreground,
					headerTitleStyle: { color: foreground, fontWeight: "600" },
				}}
			>
				<Stack.Screen name="(tabs)" options={{ headerShown: false }} />
				<Stack.Screen name="post/[id]" options={{ title: "Post" }} />
				<Stack.Screen name="news/[id]" options={{ title: "Story" }} />
				<Stack.Screen name="entry/[kind]/[slug]" options={{ title: "" }} />
				<Stack.Screen
					name="sign-in"
					options={{ presentation: "modal", title: "Sign in" }}
				/>
			</Stack>
		</>
	);
}

export default function Layout() {
	return (
		<GestureHandlerRootView style={{ flex: 1 }}>
			<KeyboardProvider>
				<QueryClientProvider client={queryClient}>
					<AppThemeProvider>
						<HeroUINativeProvider>
							<StackLayout />
						</HeroUINativeProvider>
					</AppThemeProvider>
				</QueryClientProvider>
			</KeyboardProvider>
		</GestureHandlerRootView>
	);
}
