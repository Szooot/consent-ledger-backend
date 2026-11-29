import { type Hex } from 'viem';
import z from 'zod';

export const loginRequestSchema = z.object({
  message: z.string().min(1).max(2000),
  signature: z
    .string()
    .regex(/^0x([0-9a-fA-F]{2})+$/, 'Expected 0x-prefixed hex')
    .transform((value) => value as Hex),
});

export type LoginRequest = z.output<typeof loginRequestSchema>;
