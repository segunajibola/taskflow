import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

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
    queryFn: categoriesService.list,
    enabled: !!user,
  })
}

function useKeys() {
  const { user } = useAuth()
  const uid = user?.id ?? 'anonymous'
  return { qc: useQueryClient(), key: categoryKeys.list(uid), tasksKey: taskKeys.list(uid) }
}

const byName = (a: Category, b: Category) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

export function useCreateCategory() {
  const { qc, key } = useKeys()
  return useMutation({
    mutationFn: (name: string) => categoriesService.create(name),
    onSuccess: (created) => {
      qc.setQueryData<Category[]>(key, (list) => [...(list ?? []), created].sort(byName))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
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
