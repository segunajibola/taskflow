import { CalendarDays, Clock, Flag, Loader2, Plus, Repeat, SlidersHorizontal, Tag, X } from 'lucide-react'
import { useId, useMemo, useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { findCategoryByName, useCategories, useCreateCategory } from '@/hooks/useCategories'
import { useNow } from '@/hooks/useNow'
import { useTaskUI } from '@/hooks/useTaskUI'
import { useCreateTask } from '@/hooks/useTasks'
import { useTimeZone } from '@/hooks/useTimeZone'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import type { Category } from '@/types/task'
import { ALL_DAY_TIME, dayKey, formatDayKey, relativeDayLabel, zonedToUtc } from '@/utils/dates'
import { categoryKey, parseQuickAdd, type QuickAddPart } from '@/utils/quick-add'
import { PRIORITY_META, REPEAT_LABELS } from './task-meta'

function matchCategory(categories: Category[] | undefined, typed: string | null) {
  if (!typed) return undefined
  return categories?.find((c) => categoryKey(c.name) === categoryKey(typed))
}

const newCategoryName = (typed: string) => typed.replace(/[-_]+/g, ' ').trim()

/**
 * One-line task entry: "Gym tomorrow 7am #health !high". Shows what it
 * understood as chips; tap a chip's × to keep those words in the title.
 */
export function QuickAdd({ className }: { className?: string }) {
  const now = useNow()
  const tz = useTimeZone()
  const categories = useCategories()
  const createCategory = useCreateCategory()
  const createTask = useCreateTask()
  const { openCreate, openDetails } = useTaskUI()
  const { toast } = useToast()
  const hintId = useId()
  const [text, setText] = useState('')
  const [ignore, setIgnore] = useState<ReadonlySet<QuickAddPart>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const parsed = useMemo(() => parseQuickAdd(text, { now, tz, ignore }), [text, now, tz, ignore])
  const category = matchCategory(categories.data, parsed.categoryName)
  const today = dayKey(now, tz)

  const reset = () => {
    setText('')
    setIgnore(new Set())
    setError(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!parsed.title) {
      setError(text.trim() ? 'Add a title as well, e.g. "Gym tomorrow 7am".' : null)
      return
    }
    if (parsed.title.length > 200) {
      setError('Keep the title under 200 characters.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      let categoryId = category?.id ?? null
      if (!categoryId && parsed.categoryName) {
        const created = await createCategory.mutateAsync(newCategoryName(parsed.categoryName))
        categoryId = created.category.id
      }
      const dueAt = parsed.dueDate ? zonedToUtc(parsed.dueDate, parsed.dueTime ?? ALL_DAY_TIME, tz).toISOString() : null
      const { op } = await createTask.mutateAsync({
        fields: {
          title: parsed.title,
          description: null,
          priority: parsed.priority ?? 'medium',
          category_id: categoryId,
          due_at: dueAt,
          repeat_rule: parsed.dueDate ? parsed.repeatRule : null,
        },
        reminderTimes: [],
      })
      const id = op.kind === 'task.create' ? op.task.id : null
      toast({
        title: 'Task added',
        description: parsed.title,
        action: id ? { label: 'Open', onClick: () => openDetails(id) } : undefined,
      })
      reset()
    } catch {
      // useCreateTask already shows what went wrong; keep the text so nothing is lost.
    } finally {
      setBusy(false)
    }
  }

  const moreOptions = () => {
    const existing = category ?? findCategoryByName(categories.data, newCategoryName(parsed.categoryName ?? ''))
    openCreate({
      title: parsed.title || text.trim(),
      dueDate: parsed.dueDate ?? undefined,
      dueTime: parsed.dueTime ?? undefined,
      repeatRule: parsed.repeatRule ?? undefined,
      priority: parsed.priority ?? undefined,
      categoryId: existing?.id,
      newCategoryName: !existing && parsed.categoryName ? newCategoryName(parsed.categoryName) : undefined,
    })
    reset()
  }

  const chips: { part: QuickAddPart; icon: typeof Tag; label: string }[] = []
  if (parsed.dueDate) chips.push({ part: 'date', icon: CalendarDays, label: relativeDayLabel(parsed.dueDate, today) })
  if (parsed.found.time && parsed.dueTime) chips.push({ part: 'time', icon: Clock, label: parsed.dueTime })
  if (parsed.repeatRule) chips.push({ part: 'repeat', icon: Repeat, label: REPEAT_LABELS[parsed.repeatRule] })
  if (parsed.priority) chips.push({ part: 'priority', icon: Flag, label: PRIORITY_META[parsed.priority].label })
  if (parsed.categoryName)
    chips.push({
      part: 'category',
      icon: Tag,
      label: category ? category.name : `New: ${newCategoryName(parsed.categoryName)}`,
    })

  return (
    <form onSubmit={(e) => void submit(e)} className={cn('bg-card rounded-xl border', className)}>
      <div className="flex items-center gap-1 py-1 pr-1 pl-3">
        <Plus className="text-muted-foreground size-4 shrink-0" aria-hidden />
        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setError(null)
            if (!e.target.value.trim()) setIgnore(new Set())
          }}
          placeholder="Quick add: Gym tomorrow 7am #health !high"
          aria-label="Quick add a task"
          aria-describedby={text.trim() ? hintId : undefined}
          enterKeyHint="done"
          autoComplete="off"
          maxLength={400}
          className="placeholder:text-muted-foreground h-10 min-w-0 flex-1 bg-transparent text-[15px] outline-none"
        />
        {text.trim() && (
          <>
            <Button type="button" variant="ghost" size="icon" aria-label="More options" onClick={moreOptions}>
              <SlidersHorizontal aria-hidden />
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              Add
            </Button>
          </>
        )}
      </div>

      {text.trim() && (
        <div className="flex flex-wrap items-center gap-1.5 border-t px-3 py-2" aria-live="polite">
          {chips.length === 0 ? (
            <p id={hintId} className="text-muted-foreground text-xs">
              Try “tomorrow 9am”, “every monday”, “in 3 days”, “#work”, “!high”.
            </p>
          ) : (
            <>
              <span id={hintId} className="sr-only">
                Understood:
              </span>
              {chips.map(({ part, icon: Icon, label }) => (
                <span key={part} className="bg-muted flex h-7 items-center gap-1 rounded-full pr-1 pl-2.5 text-xs">
                  <Icon className="text-muted-foreground size-3.5" aria-hidden />
                  {part === 'date' && parsed.dueDate && relativeDayLabel(parsed.dueDate, today) !== formatDayKey(parsed.dueDate, today)
                    ? `${label} (${formatDayKey(parsed.dueDate, today)})`
                    : label}
                  {/* A date worked out from a time or repeat has no words of its own to keep. */}
                  {parsed.found[part] && (
                  <button
                    type="button"
                    aria-label={`Don't use ${part}: keep "${parsed.found[part]}" in the title`}
                    onClick={() => setIgnore((s) => new Set([...s, part]))}
                    className="text-muted-foreground hover:text-foreground hover:bg-background focus-visible:ring-ring/50 rounded-full p-0.5 outline-none focus-visible:ring-[3px]"
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                  )}
                </span>
              ))}
            </>
          )}
        </div>
      )}
      {error && (
        <p className="text-destructive border-t px-3 py-2 text-xs" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
