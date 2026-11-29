import { ApiBody, type SchemaObject } from '@nestjs/swagger';
import z from 'zod';

export function ApiZodBody(schema: z.ZodType, description?: string) {
  return ApiBody({
    description,
    schema: z.toJSONSchema(schema, {
      io: 'input',
      target: 'openapi-3.0',
      unrepresentable: 'any',
    }) as SchemaObject,
  });
}
