import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { useThemeColor } from "heroui-native";
import type { ComponentProps } from "react";

type IconName = ComponentProps<typeof Ionicons>["name"];

function tabIcon(name: IconName, active: IconName) {
	return ({
		color,
		focused,
		size,
	}: {
		color: string;
		focused: boolean;
		size: number;
	}) => (
		<Ionicons color={color} name={focused ? active : name} size={size - 2} />
	);
}

export default function TabLayout() {
	const foreground = useThemeColor("foreground");
	const background = useThemeColor("background");
	const border = useThemeColor("border");
	const muted = useThemeColor("muted");

	return (
		<Tabs
			screenOptions={{
				headerShadowVisible: false,
				headerStyle: {
					backgroundColor: background,
					borderBottomColor: border,
					borderBottomWidth: 1,
				},
				headerTintColor: foreground,
				headerTitleStyle: { color: foreground, fontWeight: "600" },
				sceneStyle: { backgroundColor: background },
				tabBarActiveTintColor: foreground,
				tabBarInactiveTintColor: muted,
				tabBarLabelStyle: { fontSize: 11, fontWeight: "500" },
				tabBarStyle: {
					backgroundColor: background,
					borderTopColor: border,
				},
			}}
		>
			<Tabs.Screen
				name="index"
				options={{
					title: "Home",
					headerTitle: "Update Night",
					tabBarIcon: tabIcon("home-outline", "home"),
				}}
			/>
			<Tabs.Screen
				name="directory"
				options={{
					title: "Directory",
					tabBarIcon: tabIcon("grid-outline", "grid"),
				}}
			/>
			<Tabs.Screen
				name="search"
				options={{
					title: "Search",
					tabBarIcon: tabIcon("search-outline", "search"),
				}}
			/>
			<Tabs.Screen
				name="saved"
				options={{
					title: "Saved",
					tabBarIcon: tabIcon("bookmark-outline", "bookmark"),
				}}
			/>
			<Tabs.Screen
				name="profile"
				options={{
					title: "Profile",
					tabBarIcon: tabIcon("person-circle-outline", "person-circle"),
				}}
			/>
		</Tabs>
	);
}
