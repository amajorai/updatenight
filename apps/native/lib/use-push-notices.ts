import { type Href, router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect } from "react";

import { authClient } from "@/lib/auth-client";
import { type NotificationResponse, PUSH_SETUP } from "@/lib/notifications";
import { refreshPhoneAlerts } from "@/lib/phone-push";
import { pushTarget } from "@/lib/push";
import { queryClient } from "@/lib/query-client";
import { SITE_URL } from "@/lib/site";

function openNotice(response: NotificationResponse) {
	const { data } = response.notification.request.content;
	const target = pushTarget(data?.url);
	if (target?.kind === "screen") {
		router.push(target.href as Href);
	} else if (target) {
		WebBrowser.openBrowserAsync(`${SITE_URL}${target.path}`);
	}
}

/** One tap: the same notice can come again later under the same id. */
function tapKey({ notification }: NotificationResponse): string {
	return `${notification.request.identifier}:${notification.date}`;
}

/** For the root layout: opens tapped notices and keeps this phone known. */
export function usePushNotices() {
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;

	useEffect(() => {
		if (!PUSH_SETUP) {
			return;
		}
		const { notifications } = PUSH_SETUP;
		// Without this a notice is not shown while the app is open.
		notifications.setNotificationHandler({
			handleNotification: async () => ({
				shouldPlaySound: false,
				shouldSetBadge: false,
				shouldShowBanner: true,
				shouldShowList: true,
			}),
		});
		let opened = "";
		const open = (response: NotificationResponse) => {
			const key = tapKey(response);
			if (key !== opened) {
				opened = key;
				openNotice(response);
			}
			// Or the next start would open it again.
			notifications.clearLastNotificationResponse();
		};
		// The tap that started the app, then every later one.
		const first = notifications.getLastNotificationResponse();
		if (first) {
			open(first);
		}
		const listener =
			notifications.addNotificationResponseReceivedListener(open);
		return () => listener.remove();
	}, []);

	useEffect(() => {
		if (userId) {
			refreshPhoneAlerts(userId)
				.catch(() => {
					// No network, or alerts are off on the server: the next start tries again.
				})
				.then(() =>
					queryClient.invalidateQueries({ queryKey: ["phone-alerts-device"] }),
				);
		}
	}, [userId]);
}
