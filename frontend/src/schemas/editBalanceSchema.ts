import { z } from "zod";

export const editBalanceFormSchema = z.object({
  balance: z.string().transform((value) => value.replace(/\./g, "").replace(",", "."))
    .refine((value) => /^-?\d{1,13}(?:\.\d{1,2})?$/.test(value)),
});

export type EditBalanceFormData = z.infer<typeof editBalanceFormSchema>;
