import { Check, Loader2, Pencil, Plus, Tag, Trash2, X } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useCategories, useCreateCategory, useDeleteCategory, useRenameCategory } from '@/hooks/useCategories'
import { useTasks } from '@/hooks/useTasks'
import { categoryNameSchema } from '@/lib/validation/task-schemas'
import type { Category } from '@/types/task'
import { friendlyMessage } from '@/utils/auth-errors'

export function CategoryManager() {
  const categories = useCategories()
  const tasks = useTasks()
  const create = useCreateCategory()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const counts = new Map<string, number>()
  for (const t of tasks.data ?? []) {
    if (t.category_id && t.status !== 'archived') counts.set(t.category_id, (counts.get(t.category_id) ?? 0) + 1)
  }

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = categoryNameSchema.safeParse(name)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid name')
      return
    }
    setError(null)
    try {
      const { existed } = await create.mutateAsync(parsed.data)
      if (existed) {
        setError('You already have a category with that name.')
        return
      }
      setName('')
    } catch (err) {
      setError(friendlyMessage(err))
    }
  }

  return (
    <div className="flex flex-col">
      {categories.isPending ? (
        <div className="flex flex-col gap-2 p-4">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-6 w-1/3" />
        </div>
      ) : categories.isError ? (
        <p className="text-destructive p-4 text-sm">{friendlyMessage(categories.error)}</p>
      ) : categories.data.length === 0 ? (
        <p className="text-muted-foreground flex items-center gap-2 px-4 py-3 text-sm">
          <Tag className="size-4" aria-hidden /> No categories yet. Add one below.
        </p>
      ) : (
        <ul className="divide-y">
          {categories.data.map((c) => (
            <CategoryRow key={c.id} category={c} count={counts.get(c.id) ?? 0} />
          ))}
        </ul>
      )}

      <form onSubmit={(e) => void add(e)} className="flex flex-col gap-1.5 border-t p-3">
        <div className="flex gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="New category, e.g. Work"
            aria-label="New category name"
            aria-invalid={!!error}
            maxLength={50}
            className="h-10"
          />
          <Button type="submit" disabled={create.isPending || !name.trim()}>
            {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
            Add
          </Button>
        </div>
        {error && (
          <p className="text-destructive text-xs" role="alert">
            {error}
          </p>
        )}
      </form>
    </div>
  )
}

function CategoryRow({ category, count }: { category: Category; count: number }) {
  const rename = useRenameCategory()
  const remove = useDeleteCategory()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(category.name)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = categoryNameSchema.safeParse(value)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid name')
      return
    }
    try {
      await rename.mutateAsync({ id: category.id, name: parsed.data })
      setEditing(false)
      setError(null)
    } catch (err) {
      setError(friendlyMessage(err))
    }
  }

  if (editing) {
    return (
      <li className="px-3 py-2">
        <form onSubmit={(e) => void save(e)} className="flex items-center gap-2">
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label={`Rename ${category.name}`}
            autoFocus
            maxLength={50}
            className="h-9"
          />
          <Button type="submit" size="icon" variant="ghost" aria-label="Save name" disabled={rename.isPending}>
            <Check aria-hidden />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Cancel rename"
            onClick={() => {
              setEditing(false)
              setValue(category.name)
              setError(null)
            }}
          >
            <X aria-hidden />
          </Button>
        </form>
        {error && (
          <p className="text-destructive mt-1 text-xs" role="alert">
            {error}
          </p>
        )}
      </li>
    )
  }

  return (
    <li className="flex items-center gap-2 py-1.5 pr-2 pl-4">
      <span className="min-w-0 flex-1 truncate text-sm">{category.name}</span>
      <span className="text-muted-foreground text-xs tabular-nums">
        {count} task{count === 1 ? '' : 's'}
      </span>
      <Button size="icon" variant="ghost" aria-label={`Rename ${category.name}`} onClick={() => setEditing(true)}>
        <Pencil aria-hidden />
      </Button>
      <Button size="icon" variant="ghost" aria-label={`Delete ${category.name}`} onClick={() => setConfirm(true)}>
        <Trash2 aria-hidden />
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Delete "${category.name}"?`}
        description={count > 0 ? `Its ${count} task${count === 1 ? '' : 's'} will be kept, just without a category.` : undefined}
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() => remove.mutate(category.id, { onSettled: () => setConfirm(false) })}
      />
    </li>
  )
}
