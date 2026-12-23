/** Shared primitive schemas: a JSON value and a JSON Schema object. */
import { z } from 'zod';

/** An arbitrary JSON value (tool results, rendered payloads). */
export const jsonValue: z.ZodType = z.unknown();

/** A JSON Schema object (Pydantic-emitted). Permissive; parsed by the auto-form. */
export const jsonSchema = z.record(z.string(), z.unknown());
