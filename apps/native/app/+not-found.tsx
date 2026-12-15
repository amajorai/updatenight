import { type Href, router, Stack } from "expo-router";
import { View } from "react-native";

import { EmptyState } from "@/components/ui";

export default function NotFoundScreen() {
	return (
		<>
			<Stack.Screen options={{ title: "Not found" }} />
			<View className="flex-1 bg-background">
				<EmptyState
					actionLabel="Go home"
					body="This page is not in the app."
					icon="compass-outline"
					onAction={() => router.replace("/" as Href)}
					title="Page not found"
				/>
			</View>
		</>
	);
}
