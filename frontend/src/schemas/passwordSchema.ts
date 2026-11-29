import { z } from 'zod';

export const passwordSchema = z.string()
  .min(8, 'reset_password_length')
  .max(128, 'reset_password_max_length')
  .regex(/\p{Lu}/u, 'password_composition')
  .regex(/\p{Ll}/u, 'password_composition')
  .regex(/[0-9]/, 'password_composition');
