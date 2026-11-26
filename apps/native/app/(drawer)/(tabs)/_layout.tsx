import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { useThemeColor } from "heroui-native";
import { Platform } from "react-native";

import { ThemeToggle } from "@/components/theme-toggle";

export default function TabLayout() {
	const themeColorForeground = useThemeColor("foreground");
	const themeColorBackground = useThemeColor("background");
	const themeColorBorder = useThemeColor("border");
	const themeColorAccent = useThemeColor("accent");
	const webTabBarSize =
		Platform.OS === "web" ? { height: 72, paddingBottom: 8 } : {};

	return (
		<Tabs
			screenOptions={{
				headerStyle: {
					backgroundColor: themeColorBackground,
				},
				headerTintColor: themeColorForeground,
				headerTitleStyle: {
					color: themeColorForeground,
					fontWeight: "600",
				},
				headerRight: () => <ThemeToggle />,
				tabBarStyle: {
					...webTabBarSize,
					backgroundColor: themeColorBackground,
					borderTopColor: themeColorBorder,
				},
				tabBarActiveTintColor: themeColorAccent,
				tabBarInactiveTintColor: themeColorForeground,
			}}
		>
			<Tabs.Screen
				name="index"
				options={{
					title: "Feed",
					tabBarIcon: ({ color, size }) => (
						<Ionicons color={color} name="newspaper-outline" size={size} />
					),
				}}
			/>
			<Tabs.Screen
				name="explore"
				options={{
					title: "Explore",
					tabBarIcon: ({ color, size }) => (
						<Ionicons color={color} name="grid-outline" size={size} />
					),
				}}
			/>
			<Tabs.Screen
				name="search"
				options={{
					title: "Search",
					tabBarIcon: ({ color, size }) => (
						<Ionicons color={color} name="search-outline" size={size} />
					),
				}}
			/>
			<Tabs.Screen
				name="profile"
				options={{
					title: "Profile",
					tabBarIcon: ({ color, size }) => (
						<Ionicons color={color} name="person-outline" size={size} />
					),
				}}
			/>
		</Tabs>
	);
}
