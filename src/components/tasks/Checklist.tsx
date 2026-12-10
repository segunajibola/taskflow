import { Check, ListChecks, Plus, X } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAddSubtask, useDeleteSubtask, useUpdateSubtask } from '@/hooks/useTasks'
import { cn } from '@/lib/utils'
import type { Subtask, TaskWithReminders } from '@/types/task'

const MAX_ITEMS = 50

/** A task's checklist: tick, rename (tap the text), remove and add steps. */
export function Checklist({ task, readOnly }: { task: TaskWithReminders; readOnly?: boolean }) {
  const add = useAddSubtask()
  const [draft, setDraft] = useState('')
  const items = task.subtasks
  const done = items.filter((s) => s.is_done).length

  const addItem = () => {
    const title = draft.trim().slice(0, 200)
    if (!title || items.length >= MAX_ITEMS) return
    const position = items.reduce((max, s) => Math.max(max, s.position), -1) + 1
    add.mutate({ taskId: task.id, title, position })
    setDraft('')
  }

  return (
    <div>
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
        <ListChecks className="text-muted-foreground size-4" aria-hidden /> Checklist
        {items.length > 0 && (
          <span className="text-muted-foreground ml-auto text-xs font-normal">
            {done}/{items.length} done
          </span>
        )}
      </h3>

      {items.length > 0 && (
        <>
          <div
            className="bg-muted mb-2 h-1 overflow-hidden rounded-full"
            role="progressbar"
            aria-label="Checklist progress"
            aria-valuemin={0}
            aria-valuemax={items.length}
            aria-valuenow={done}
          >
            <div className="bg-status-completed h-full transition-[width]" style={{ width: `${(done / items.length) * 100}%` }} />
          </div>
          <ul className="flex flex-col">
            {items.map((s) => (
              <ChecklistItem key={s.id} item={s} readOnly={readOnly} />
            ))}
          </ul>
        </>
      )}

      {items.length === 0 && readOnly && <p className="text-muted-foreground text-sm">None</p>}

      {!readOnly && (
        <div className="mt-2 flex gap-2">
          <Input
            aria-label="New checklist item"
            placeholder={items.length >= MAX_ITEMS ? `Up to ${MAX_ITEMS} items` : 'Add a step'}
            disabled={items.length >= MAX_ITEMS}
            maxLength={200}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addItem()
              }
            }}
            className="h-9"
          />
          <Button type="button" variant="outline" size="sm" className="h-9" disabled={!draft.trim()} onClick={addItem}>
            <Plus aria-hidden /> Add
          </Button>
        </div>
      )}
    </div>
  )
}

function ChecklistItem({ item, readOnly }: { item: Subtask; readOnly?: boolean }) {
  const update = useUpdateSubtask()
  const remove = useDeleteSubtask()
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(item.title)

  const save = () => {
    const next = title.trim().slice(0, 200)
    setEditing(false)
    if (!next) {
      setTitle(item.title)
      return
    }
    if (next !== item.title) update.mutate({ id: item.id, taskId: item.task_id, patch: { title: next } })
  }

  return (
    <li className="group flex min-h-10 items-center gap-2">
      <button
        type="button"
        role="checkbox"
        aria-checked={item.is_done}
        aria-label={item.title}
        disabled={readOnly}
        onClick={() => update.mutate({ id: item.id, taskId: item.task_id, patch: { is_done: !item.is_done } })}
        className={cn(
          'focus-visible:ring-ring/50 flex size-5 shrink-0 items-center justify-center rounded-md border-2 outline-none transition-colors focus-visible:ring-[3px]',
          item.is_done ? 'bg-status-completed border-status-completed text-white' : 'border-muted-foreground/50 hover:border-foreground',
        )}
      >
        {item.is_done && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
      </button>

      {editing ? (
        <Input
          autoFocus
          aria-label="Edit checklist item"
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              save()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              setTitle(item.title)
              setEditing(false)
            }
          }}
          className="h-8 flex-1"
        />
      ) : (
        <button
          type="button"
          disabled={readOnly}
          onClick={() => {
            setTitle(item.title)
            setEditing(true)
          }}
          aria-label={`Rename "${item.title}"`}
          className={cn(
            'focus-visible:ring-ring/50 min-w-0 flex-1 rounded-md py-1 text-left text-sm break-words outline-none focus-visible:ring-[3px]',
            item.is_done && 'text-muted-foreground line-through decoration-1',
          )}
        >
          {item.title}
        </button>
      )}

      {!readOnly && !editing && (
        <button
          type="button"
          onClick={() => remove.mutate({ id: item.id, taskId: item.task_id })}
          aria-label={`Remove "${item.title}"`}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-md p-1.5 outline-none focus-visible:ring-[3px] md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </li>
  )
}
