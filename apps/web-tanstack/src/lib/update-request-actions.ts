import { createServerFn } from "@tanstack/react-start";
import { publicWriteIdentity, submitPublicUpdate, updateRequestInput } from "@updatenight/api/public-writes";
import { authMiddleware } from "@/middleware/auth";
export const submitUpdateRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(updateRequestInput)
  .handler(async ({ data, context }) => {
    try {
      const ok = await submitPublicUpdate(data, publicWriteIdentity(context.headers, context.session?.user.id));
      return ok ? { ok: true } : { ok: false, error: "Not found" };
    } catch { return { ok: false, error: "Unable to submit request. Please try later." }; }
  });
