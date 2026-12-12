/**
 * The old addresses of the stack pages and where they live now (next.config
 * redirects). The working list moved from /cart to /stacks/yours on 13 Dec;
 * /stack and /my-stack are names people guess for it. Shared stacks keep
 * /stacks/<id>.
 */
export const YOUR_STACK_PATH = "/stacks/yours";
export const STACKS_PATH = "/stacks";
export const STACKS_GUIDE_PATH = "/docs/user-guide/stacks";

export const STACK_REDIRECTS: readonly {
	destination: string;
	permanent: true;
	source: string;
}[] = [
	{ source: "/cart", destination: YOUR_STACK_PATH, permanent: true },
	{ source: "/stack", destination: YOUR_STACK_PATH, permanent: true },
	{ source: "/my-stack", destination: YOUR_STACK_PATH, permanent: true },
	{
		source: "/docs/user-guide/cart",
		destination: STACKS_GUIDE_PATH,
		permanent: true,
	},
];
