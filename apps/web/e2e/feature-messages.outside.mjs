/** The drawn profile pictures of people without a photo. */
export const answers = {
	"api.dicebear.com": () =>
		new Response(
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5 5"><rect width="5" height="5" fill="#dfe7f2"/><path d="M1 1h1v1h1V1h1v2H3v1H2V3H1z" fill="#3b6fb5"/></svg>',
			{ headers: { "content-type": "image/svg+xml" } }
		),
};
