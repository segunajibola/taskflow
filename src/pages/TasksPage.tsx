import { ArrowUpDown, Plus, Search, SearchX, X } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router'

import { PageHeader } from '@/components/layout/PageHeader'
import { QuickAdd } from '@/components/tasks/QuickAdd'
import { TaskList, TaskListSkeleton } from '@/components/tasks/TaskList'
import { PRIORITY_META } from '@/components/tasks/task-meta'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useCategories } from '@/hooks/useCategories'
import { useNow } from '@/hooks/useNow'
import { useTaskUI } from '@/hooks/useTaskUI'
import { useTasks } from '@/hooks/useTasks'
import { useTimeZone } from '@/hooks/useTimeZone'
import { PRIORITIES, type TaskPriority } from '@/types/task'
import { categoryMap } from '@/utils/categories'
import { DEFAULT_QUERY, queryTasks, type SortKey, type StatusFilter, type TaskQuery } from '@/utils/task-logic'

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'active', label: 'To do' },
  { value: 'today', label: 'Today' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'no_date', label: 'No date' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'Everything' },
]

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'due', label: 'Due date' },
  { value: 'priority', label: 'Priority' },
  { value: 'created', label: 'Newest first' },
  { value: 'title', label: 'Title (A–Z)' },
]

const isStatus = (v: string | null): v is StatusFilter => STATUS_OPTIONS.some((o) => o.value === v)
const isSort = (v: string | null): v is SortKey => SORT_OPTIONS.some((o) => o.value === v)
const isPriority = (v: string | null): v is TaskPriority => !!v && (PRIORITIES as readonly string[]).includes(v)

export default function TasksPage() {
  const now = useNow()
  const tz = useTimeZone()
  const tasks = useTasks()
  const categories = useCategories()
  const { openCreate } = useTaskUI()
  const [params, setParams] = useSearchParams()
  const searchRef = useRef<HTMLInputElement>(null)

  // Filters live in the URL so links (e.g. from dashboard cards) and the back button work.
  const query: TaskQuery = {
    search: params.get('q') ?? '',
    status: isStatus(params.get('status')) ? (params.get('status') as StatusFilter) : DEFAULT_QUERY.status,
    categoryId: params.get('category') ?? 'all',
    priority: isPriority(params.get('priority')) ? (params.get('priority') as TaskPriority) : 'all',
    sort: isSort(params.get('sort')) ? (params.get('sort') as SortKey) : DEFAULT_QUERY.sort,
  }

  const update = (key: string, value: string, defaultValue: string) => {
    const next = new URLSearchParams(params)
    if (value === defaultValue || value === '') next.delete(key)
    else next.set(key, value)
    next.delete('focus')
    setParams(next, { replace: true })
  }

  useEffect(() => {
    if (params.get('focus') === 'search') searchRef.current?.focus()
  }, [params])

  const cats = useMemo(() => categoryMap(categories.data), [categories.data])
  const results = useMemo(
    () => (tasks.data ? queryTasks(tasks.data, query, now, tz) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks.data, query.search, query.status, query.categoryId, query.priority, query.sort, now, tz],
  )
  const filtersActive =
    !!query.search || query.status !== 'active' || query.categoryId !== 'all' || query.priority !== 'all'

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="All tasks"
        action={
          <Button size="sm" onClick={() => openCreate()} className="hidden md:inline-flex">
            <Plus aria-hidden /> Add task
          </Button>
        }
      />

      <QuickAdd />

      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
          <Input
            ref={searchRef}
            type="search"
            inputMode="search"
            placeholder="Search titles and notes"
            aria-label="Search tasks"
            className="pl-9"
            value={query.search}
            onChange={(e) => update('q', e.target.value, '')}
          />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <NativeSelect
            aria-label="Status"
            value={query.status}
            onChange={(e) => update('status', e.target.value, DEFAULT_QUERY.status)}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Category"
            value={query.categoryId}
            onChange={(e) => update('category', e.target.value, 'all')}
          >
            <option value="all">All categories</option>
            <option value="none">No category</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Priority"
            value={query.priority}
            onChange={(e) => update('priority', e.target.value, 'all')}
          >
            <option value="all">Any priority</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_META[p].label}
              </option>
            ))}
          </NativeSelect>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="h-11">
                <ArrowUpDown aria-hidden />
                <span className="truncate">{SORT_OPTIONS.find((o) => o.value === query.sort)?.label}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Sort by</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={query.sort} onValueChange={(v) => update('sort', v, DEFAULT_QUERY.sort)}>
                {SORT_OPTIONS.map((o) => (
                  <DropdownMenuRadioItem key={o.value} value={o.value}>
                    {o.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {filtersActive && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground" aria-live="polite">
              {results.length} task{results.length === 1 ? '' : 's'}
            </span>
            <Button variant="ghost" size="sm" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
              <X aria-hidden /> Clear filters
            </Button>
          </div>
        )}
      </div>

      {tasks.isPending ? (
        <TaskListSkeleton rows={5} />
      ) : tasks.isError ? (
        <ErrorState title="Couldn't load your tasks" error={tasks.error} onRetry={() => void tasks.refetch()} />
      ) : results.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title={filtersActive ? 'No matching tasks' : 'No tasks to do'}
          description={filtersActive ? 'Try a different search or clear the filters.' : 'Everything is done, or nothing added yet.'}
          action={
            !filtersActive && (
              <Button onClick={() => openCreate()}>
                <Plus aria-hidden /> Add a task
              </Button>
            )
          }
        />
      ) : (
        <TaskList tasks={results} categories={cats} now={now} tz={tz} />
      )}
    </div>
  )
}
