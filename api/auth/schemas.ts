import { z } from 'zod';

export const loginSchema = z
  .object({
    identifier: z.string().trim().min(1).max(160),
    password: z.string().min(12).max(256),
  })
  .strict();

export const refreshSchema = z
  .object({
    refreshToken: z.string().min(32).max(512),
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
