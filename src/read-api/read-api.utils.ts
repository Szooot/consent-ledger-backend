import { type CompanySummary, type Page } from './read-api.types.js';

export function finiteDate(value: unknown): Date | null {
  return value instanceof Date && Number.isFinite(value.getTime())
    ? value
    : null;
}

export function companySummary(
  name: string | null,
  verifiedAt: Date | null,
): CompanySummary | null {
  return name === null ? null : { name, verified: verifiedAt !== null };
}

export function toPage<T>(
  items: T[],
  total: number | string | bigint,
  limit: number,
  offset: number,
): Page<T> {
  return { items, total: Number(total), limit, offset };
}
