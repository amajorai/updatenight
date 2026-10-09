import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { entryIdSchema, publicWriteIdentity, recordPublicView } from "@updatenight/api/public-writes";
import { authMiddleware } from "@/middleware/auth";
export const trackView = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(z.object({ entryId: entryIdSchema }))
  .handler(async ({ data, context }) => {
    await recordPublicView(data.entryId, publicWriteIdentity(context.headers, context.session?.user.id), context.session?.user.id);
  });
