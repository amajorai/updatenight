"use server";

export async function updateProfileAction(data: {
	name: string;
	username: string;
}): Promise<void> {
	const { auth } = await import("@updatenight/auth");
	const { headers } = await import("next/headers");
	const headersList = await headers();
	await auth.api.updateUser({
		body: { name: data.name, username: data.username },
		headers: headersList,
	});
}
