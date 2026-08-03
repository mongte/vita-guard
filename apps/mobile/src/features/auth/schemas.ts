import { z } from 'zod';

export const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254);

export const otpSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'OTP must be 6 digits');
