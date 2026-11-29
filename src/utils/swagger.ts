import { ApiBody, type SchemaObject } from '@nestjs/swagger';
import z from 'zod';

// Documents a request body with the same zod schema that validates it, so the docs
// can't drift from the validation. `io: 'input'` describes what the client sends
// (e.g. a decimal string), not what the transforms make of it (a bigint).
export function ApiZodBody(schema: z.ZodType, description?: string) {
  return ApiBody({
    description,
    schema: z.toJSONSchema(schema, {
      io: 'input',
      target: 'openapi-3.0',
      // Refinements and other checks JSON Schema can't express are left out
      // instead of throwing.
      unrepresentable: 'any',
    }) as SchemaObject,
  });
}
