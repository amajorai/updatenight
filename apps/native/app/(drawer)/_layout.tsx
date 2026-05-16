import { Ionicons } from "@expo/vector-icons";
import { Drawer } from "expo-router/drawer";
import { useThemeColor } from "heroui-native";

import { ThemeToggle } from "@/components/theme-toggle";

function DrawerLayout() {
	const themeColorForeground = useThemeColor("foreground");
	const themeColorBackground = useThemeColor("background");

	return (
		<Drawer
			initialRouteName="(tabs)"
			screenOptions={{
				headerTintColor: themeColorForeground,
				headerStyle: { backgroundColor: themeColorBackground },
				headerTitleStyle: {
					fontWeight: "600",
					color: themeColorForeground,
				},
				headerRight: () => <ThemeToggle />,
				drawerStyle: { backgroundColor: themeColorBackground },
				drawerActiveTintColor: themeColorForeground,
				drawerInactiveTintColor: themeColorForeground,
			}}
		>
			<Drawer.Screen
				name="(tabs)"
				options={{
					headerShown: false,
					drawerLabel: "Discover",
					drawerIcon: ({ size, color }) => (
						<Ionicons color={color} name="compass-outline" size={size} />
					),
				}}
			/>
			<Drawer.Screen
				name="ai"
				options={{
					headerTitle: "AI Chat",
					drawerLabel: "AI Chat",
					drawerIcon: ({ size, color }) => (
						<Ionicons
							color={color}
							name="chatbubble-ellipses-outline"
							size={size}
						/>
					),
				}}
			/>
		</Drawer>
	);
}

export default DrawerLayout;
