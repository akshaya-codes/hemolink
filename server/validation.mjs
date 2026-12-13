import { z } from 'zod';
import { BLOOD_TYPES } from './config.mjs';
export const blood = z.enum(BLOOD_TYPES);
export const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) => Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
    'Use a real calendar date.',
  );
export const dispatchSchema = z
  .object({
    hospital_id: id,
    blood_type: blood,
    quantity_requested: z.number().int().min(1).max(100),
    priority: z.enum(['emergency', 'urgent', 'routine']).default('emergency'),
    notes: z.string().trim().max(500).default(''),
  })
  .strict();
export const hospitalSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    location_text: z.string().trim().min(2).max(250),
    contact_info: z.string().trim().min(3).max(150),
    longitude: z.number().min(-180).max(180),
    latitude: z.number().min(-90).max(90),
    active: z.boolean().default(true),
  })
  .strict();
export const bagSchema = z
  .object({
    blood_type: blood,
    quantity: z.number().int().min(1).max(100),
    collected_date: date,
    expiry_date: date,
  })
  .strict()
  .refine((v) => v.expiry_date >= v.collected_date, 'Expiry must be on or after collection.');
export const donorSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    blood_group: blood,
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{7,20}$/),
    longitude: z.number().min(-180).max(180),
    latitude: z.number().min(-90).max(90),
    city: z.string().trim().max(100).default('Vellore'),
    available: z.boolean().default(true),
    consent_to_contact: z.boolean().default(true),
    health_flags: z
      .object({
        last_donated: date.nullable().optional(),
        medications: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
        hemoglobin_level: z.number().min(0).max(30).nullable().optional(),
        notes: z.string().max(1000).default(''),
      })
      .default({}),
  })
  .strict();
export const loginSchema = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((v) => v.toLowerCase()),
    password: z.string().min(1).max(128),
  })
  .strict();
export class ApiError extends Error {
  constructor(status, message, code = 'REQUEST_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success)
    throw new ApiError(
      400,
      result.error.issues.map((i) => `${i.path.join('.') || 'request'}: ${i.message}`).join('; '),
      'VALIDATION_ERROR',
    );
  return result.data;
}
