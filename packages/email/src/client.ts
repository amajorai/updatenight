import { env } from "@updatenight/env/server";
import { Resend } from "resend";

export const resend = new Resend(env.RESEND_KEY);
