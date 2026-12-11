// Admin > Change password: every admin (super admin or team member) changes their own password.
// Pure parsing of the form, so it is unit-tested; the action is in
// src/app/admin/(protected)/account/password/actions.ts.

import { z } from "zod";
import { PASSWORD_MIN } from "./team";

export const OWN_PASSWORD_HINT = `At least ${PASSWORD_MIN} characters. Do not reuse your email password.`;
export const WRONG_CURRENT_MESSAGE = "Your current password is not right";
export const MISMATCH_MESSAGE = "The two new passwords are not the same";
export const SAME_AS_CURRENT_MESSAGE = "Choose a password that is different from your current one";

export const ownPasswordSchema = z
  .object({
    current_password: z.string({ error: "Enter your current password" }).min(1, "Enter your current password").max(200),
    new_password: z
      .string({ error: "Enter a new password" })
      .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`)
      .max(72, "Keep the password under 72 characters"),
    confirm_password: z.string({ error: "Type the new password again" }).min(1, "Type the new password again"),
  })
  .superRefine((value, ctx) => {
    if (value.new_password.length >= PASSWORD_MIN && value.confirm_password && value.confirm_password !== value.new_password) {
      ctx.addIssue({ code: "custom", path: ["confirm_password"], message: MISMATCH_MESSAGE });
    }
    if (value.current_password && value.new_password === value.current_password) {
      ctx.addIssue({ code: "custom", path: ["new_password"], message: SAME_AS_CURRENT_MESSAGE });
    }
  });
