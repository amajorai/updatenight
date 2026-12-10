import z from "zod";

export const USERNAME_REGEX = /^[a-z0-9_]+$/;

const email = z.email("Invalid email address");
const password = z.string().min(8, "Password must be at least 8 characters");

export const signInSchema = z.object({ email, password });

export const signUpSchema = z.object({
	name: z.string().min(2, "Name must be at least 2 characters"),
	username: z
		.string()
		.min(3, "Username must be at least 3 characters")
		.max(30, "Username must be at most 30 characters")
		.regex(USERNAME_REGEX, "Only lowercase letters, numbers, and underscores"),
	email,
	password,
});

/** "Forgot password": the address the password link is mailed to. */
export const passwordLinkSchema = z.object({ email });

/** The page the password link opens: the new password, typed twice. */
export const newPasswordSchema = z
	.object({ password, repeat: z.string() })
	.refine((value) => value.password === value.repeat, {
		message: "The two passwords are not the same",
		path: ["repeat"],
	});

export type SignInValues = z.infer<typeof signInSchema>;
export type SignUpValues = z.infer<typeof signUpSchema>;
