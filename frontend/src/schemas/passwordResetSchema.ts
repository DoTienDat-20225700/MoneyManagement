import { z } from "zod";
import { passwordSchema } from './passwordSchema';

export const forgotPasswordSchema = z.object({
  email: z.string().trim().min(1, "err_email_req").email("err_email_invalid"),
});

export const resetPasswordSchema = z.object({
  password: passwordSchema,
  confirmPassword: z.string().min(1, "err_confirm_password_req"),
}).refine(data => data.password === data.confirmPassword, {
  message: "err_password_match", path: ["confirmPassword"],
});

export type ForgotPasswordData = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordData = z.infer<typeof resetPasswordSchema>;
