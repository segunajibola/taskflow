import { useId, useState } from 'react'

import { cn } from '@/lib/utils'

export interface ChartBar {
  key: string
  /** short axis label, e.g. "Mon" or "12" */
  label: string
  /** full label for tooltip / screen readers, e.g. "Mon 8 Dec" */
  fullLabel: string
  value: number
  current?: boolean
}

interface CompletionChartProps {
  title: string
  bars: ChartBar[]
  unit?: string
  /** table column heading; defaults to "Tasks <unit>" */
  valueLabel?: string
  /** false = the caller already left most labels empty; show them all without clipping */
  thinLabels?: boolean
}

/**
 * Single-series bar chart of completions. One neutral ink (no legend needed;
 * the title names the series), current period emphasised and directly
 * labelled, every bar hoverable/focusable with a tooltip, plus a table view.
 */
export function CompletionChart({ title, bars, unit = 'completed', valueLabel, thinLabels = true }: CompletionChartProps) {
  const [active, setActive] = useState<string | null>(null)
  const [showTable, setShowTable] = useState(false)
  const tableId = useId()
  const max = Math.max(1, ...bars.map((b) => b.value))
  // Recessive gridline at a "nice" top value.
  const top = max <= 4 ? max : Math.ceil(max / 5) * 5

  return (
    <figure className="bg-card rounded-xl border p-4">
      <figcaption className="mb-4 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <button
          type="button"
          aria-expanded={showTable}
          aria-controls={tableId}
          onClick={() => setShowTable((v) => !v)}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-sm text-xs underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
        >
          {showTable ? 'Show chart' : 'Show table'}
        </button>
      </figcaption>

      {showTable ? (
        <table id={tableId} className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground text-left text-xs">
              <th className="pb-2 font-medium">Period</th>
              <th className="pb-2 text-right font-medium">{valueLabel ?? `Tasks ${unit}`}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {bars.map((b) => (
              <tr key={b.key}>
                <td className="py-1.5">{b.fullLabel}</td>
                <td className="py-1.5 text-right tabular-nums">{b.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          {/* top gridline + value */}
          <div className="text-muted-foreground pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 text-[10px] tabular-nums" aria-hidden>
            <span className="w-4 text-right">{top}</span>
            <span className="border-border flex-1 border-t border-dashed" />
          </div>

          <div className="ml-6 flex h-36 items-end gap-[2px] pt-3" role="list" aria-label={title}>
            {bars.map((b) => {
              const h = b.value === 0 ? 0 : Math.max(4, (b.value / top) * 100)
              const isActive = active === b.key
              return (
                <div
                  key={b.key}
                  role="listitem"
                  tabIndex={0}
                  aria-label={`${b.fullLabel}: ${b.value} ${unit}`}
                  onMouseEnter={() => setActive(b.key)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(b.key)}
                  onBlur={() => setActive(null)}
                  // Hit target is the whole column, bigger than the bar itself.
                  className="focus-visible:ring-ring/50 relative flex h-full flex-1 items-end justify-center rounded-sm outline-none focus-visible:ring-[3px]"
                >
                  {b.current && b.value > 0 && !isActive && (
                    <span className="text-foreground absolute text-[11px] font-medium tabular-nums" style={{ bottom: `calc(${h}% + 4px)` }} aria-hidden>
                      {b.value}
                    </span>
                  )}
                  <span
                    className={cn(
                      'block w-full max-w-7 rounded-t-[4px] transition-colors',
                      b.current ? 'bg-foreground' : 'bg-foreground/35',
                      isActive && 'bg-foreground/70',
                      b.current && isActive && 'bg-foreground',
                    )}
                    style={{ height: `${h}%` }}
                    aria-hidden
                  />
                  {isActive && (
                    <span
                      role="tooltip"
                      className="bg-popover text-popover-foreground pointer-events-none absolute z-10 rounded-md border px-2 py-1 text-xs whitespace-nowrap shadow-md"
                      style={{ bottom: `calc(${h}% + 8px)` }}
                    >
                      <span className="font-medium tabular-nums">{b.value}</span>{' '}
                      <span className="text-muted-foreground">{unit} · {b.fullLabel}</span>
                    </span>
                  )}
                </div>
              )
            })}
          </div>
          {/* baseline */}
          <div className="border-border ml-6 border-t" aria-hidden />
          <div className="text-muted-foreground mt-1.5 ml-6 flex gap-[2px] text-[10px]" aria-hidden>
            {bars.map((b, i) => (
              <span key={b.key} className={cn('flex-1 text-center', thinLabels ? 'truncate' : 'flex justify-center overflow-visible whitespace-nowrap', b.current && 'text-foreground font-medium')}>
                {/* Thin out labels when there are many bars. */}
                {!thinLabels || bars.length <= 8 || i % 2 === bars.length % 2 || b.current ? b.label : ''}
              </span>
            ))}
          </div>
        </div>
      )}
    </figure>
  )
}
