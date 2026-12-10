import type { Category } from '@/types/task'

/** Categories as a Map for quick lookup by id. */
export function categoryMap(categories: Category[] | undefined): Map<string, Category> {
  return new Map((categories ?? []).map((c) => [c.id, c]))
}
