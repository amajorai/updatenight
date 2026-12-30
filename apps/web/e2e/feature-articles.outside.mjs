import { pictureAnswer } from "./outside.picture.mjs";

export const PICTURES = "https://pictures.log-lantern.example";

export const answers = {
	"pictures.log-lantern.example": ({ url }) => {
		const { pathname } = new URL(url);
		if (pathname === "/cover.png") {
			return pictureAnswer(1200, 700, [220, 120, 70]);
		}
		return pathname === "/tall.png"
			? pictureAnswer(500, 1400)
			: new Response("gone", { status: 404 });
	},
};
