import { z } from "zod";

export const forgotPasswordSchema = z.object({
  email: z.string().trim().min(1, "err_email_req").email("err_email_invalid"),
});

export const resetPasswordSchema = z.object({
  password: z.string().min(8, "reset_password_length").max(128, "reset_password_max_length"),
  confirmPassword: z.string().min(1, "err_confirm_password_req"),
}).refine(data => data.password === data.confirmPassword, {
  message: "err_password_match", path: ["confirmPassword"],
});

export type ForgotPasswordData = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordData = z.infer<typeof resetPasswordSchema>;
