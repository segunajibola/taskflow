import { Link, type LinkProps } from 'react-router'

import { cn } from '@/lib/utils'

export function TextLink({ className, ...props }: LinkProps) {
  return (
    <Link
      className={cn(
        'text-foreground focus-visible:ring-ring/50 rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]',
        className,
      )}
      {...props}
    />
  )
}
