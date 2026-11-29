import { BadRequestException, type PipeTransform } from '@nestjs/common';
import z from 'zod';

// Validates a request part (e.g. the body) with a zod schema and passes on the parsed
// value, with zod transforms applied (e.g. decimal strings turned into bigint).
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<
  unknown,
  z.output<T>
> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);

    if (!result.success) {
      throw new BadRequestException({
        message: 'Invalid request',
        errors: result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    return result.data;
  }
}
