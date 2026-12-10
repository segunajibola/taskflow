import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { outbox } from '@/lib/outbox'
import { applyCategoryOps } from '@/lib/task-ops'
import { categoriesService } from '@/services/categories.service'
import type { Category } from '@/types/task'
import { useAuth } from './useAuth'
import { taskKeys } from './useTasks'

export const categoryKeys = {
  list: (userId: string) => ['categories', userId] as const,
}

export function useCategories() {
  const { user } = useAuth()
  return useQuery({
    queryKey: categoryKeys.list(user?.id ?? 'anonymous'),
    // Categories created offline show up before they've synced.
    queryFn: async () => applyCategoryOps(await categoriesService.list(), outbox.pending()),
    enabled: !!user,
  })
}

function useKeys() {
  const { user } = useAuth()
  const uid = user?.id ?? 'anonymous'
  return { qc: useQueryClient(), key: categoryKeys.list(uid), tasksKey: taskKeys.list(uid) }
}

const sameName = (a: string, b: string) => a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0

export function findCategoryByName(categories: Category[] | undefined, name: string): Category | undefined {
  return categories?.find((c) => sameName(c.name, name))
}

/**
 * Create a category (works offline). If one with the same name already
 * exists, that one is returned with `existed: true` instead.
 */
export function useCreateCategory() {
  const { qc, key } = useKeys()
  return useMutation({
    networkMode: 'always',
    mutationFn: async (name: string): Promise<{ category: Category; existed: boolean }> => {
      const existing = findCategoryByName(qc.getQueryData<Category[]>(key), name)
      if (existing) return { category: existing, existed: true }

      const category = { id: crypto.randomUUID(), name: name.trim() }
      const op = outbox.make({ kind: 'category.create', category })
      const previous = qc.getQueryData<Category[]>(key)
      qc.setQueryData<Category[]>(key, (list) => applyCategoryOps(list ?? [], [op]))
      try {
        const result = await outbox.run(op)
        if (result === 'synced') void qc.invalidateQueries({ queryKey: key })
      } catch (err) {
        qc.setQueryData(key, previous)
        throw err
      }
      return {
        category: { ...category, user_id: op.userId, created_at: op.at },
        existed: false,
      }
    },
  })
}

export function useRenameCategory() {
  const { qc, key } = useKeys()
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => categoriesService.rename(id, name),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

export function useDeleteCategory() {
  const { qc, key, tasksKey } = useKeys()
  return useMutation({
    mutationFn: (id: string) => categoriesService.remove(id),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key })
      // Its tasks are now uncategorised.
      void qc.invalidateQueries({ queryKey: tasksKey })
    },
  })
}
