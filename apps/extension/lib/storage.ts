import type { User } from "./types";

export const TOKEN_KEY = "un_token";
const USER_KEY = "un_user";

export async function getToken(): Promise<string | null> {
  const result = await browser.storage.local.get(TOKEN_KEY);
  return (result[TOKEN_KEY] as string) ?? null;
}

export async function setToken(token: string): Promise<void> {
  await browser.storage.local.set({ [TOKEN_KEY]: token });
}

export async function clearAuth(): Promise<void> {
  await browser.storage.local.remove([TOKEN_KEY, USER_KEY]);
}

export async function getUser(): Promise<User | null> {
  const result = await browser.storage.local.get(USER_KEY);
  return (result[USER_KEY] as User) ?? null;
}

export async function setUser(user: User): Promise<void> {
  await browser.storage.local.set({ [USER_KEY]: user });
}
