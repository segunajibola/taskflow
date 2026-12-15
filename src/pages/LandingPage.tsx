import {
  ArrowRight,
  BellRing,
  CalendarSync,
  ChartColumn,
  Check,
  ListChecks,
  Lock,
  Music,
  Repeat,
  Share,
  Smartphone,
  Sparkles,
  Sunrise,
  WifiOff,
} from 'lucide-react'
import { useEffect } from 'react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const FEATURES = [
  {
    icon: BellRing,
    title: 'Reminders on your phone',
    text: 'Get a notification when a task is due, and tap Done or Snooze 10 min right from it.',
  },
  {
    icon: Sparkles,
    title: 'Type it like you say it',
    text: '“Gym tomorrow 7am #health !high” becomes a task with a date, time, category and priority.',
  },
  {
    icon: CalendarSync,
    title: 'In your calendar',
    text: 'Your tasks show up in Google, Apple or Outlook Calendar and stay up to date.',
  },
  {
    icon: ListChecks,
    title: 'Checklists',
    text: 'Break a task into steps and see how far along you are.',
  },
  {
    icon: Repeat,
    title: 'Repeating tasks',
    text: 'Daily, weekdays, weekly, monthly or yearly. Finish one and the next is ready.',
  },
  {
    icon: WifiOff,
    title: 'Works offline',
    text: 'Add and tick off tasks with no signal. Everything syncs when you’re back online.',
  },
  {
    icon: Sunrise,
    title: 'Morning summary',
    text: 'One notification at the time you choose with what’s due today and what’s overdue.',
  },
  {
    icon: ChartColumn,
    title: 'See your progress',
    text: 'Tasks completed per week, your streak, and what’s still open.',
  },
  {
    icon: Music,
    title: 'Your own reminder sound',
    text: 'A gentle tone or one of your own songs plays while the app is open.',
  },
] as const

const PREVIEW = [
  { title: 'Team meeting', meta: 'Today, 9:00 AM', tag: 'High', tagClass: 'text-priority-high', done: false },
  { title: 'Buy groceries', meta: '3 of 5 items', tag: 'Home', tagClass: 'text-muted-foreground', done: true },
  { title: 'Gym', meta: 'Today, 6:00 PM · every weekday', tag: 'Health', tagClass: 'text-muted-foreground', done: false },
  { title: 'Pay electricity bill', meta: 'Tomorrow', tag: 'Urgent', tagClass: 'text-priority-urgent', done: false },
]

/**
 * Shown at "/" to first-time visitors only (see StartRoute), and at /welcome.
 * Everything described here exists in the app; no made-up numbers or reviews.
 */
export default function LandingPage() {
  useEffect(() => {
    const previous = document.title
    document.title = 'Taskflow: plan your day, get reminded, get it done'
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <div className="min-h-dvh pt-safe pb-safe">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
        <Link to="/welcome" className="flex items-center gap-2" aria-label="Taskflow">
          <img src="/favicon.svg" alt="" className="size-8 rounded-lg" />
          <span className="text-lg font-semibold tracking-tight">Taskflow</span>
        </Link>
        <Button asChild variant="ghost" size="sm">
          <Link to="/login">Log in</Link>
        </Button>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-5xl items-center gap-10 px-5 pt-8 pb-16 md:grid-cols-2 md:pt-16">
          <div>
            <h1 className="text-4xl leading-tight font-bold tracking-tight text-balance sm:text-5xl">
              Plan your day. Get reminded. Get it done.
            </h1>
            <p className="text-muted-foreground mt-4 text-lg text-pretty">
              Taskflow is a calm, simple task manager that works like an app on your phone, with reminders,
              calendar sync and offline use.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link to="/register">
                  Get started <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/login">I have an account</Link>
              </Button>
            </div>
            <p className="text-muted-foreground mt-3 text-sm">Sign up with your email. No app store needed.</p>
          </div>

          <div aria-hidden className="bg-card mx-auto w-full max-w-sm rounded-3xl border p-5 shadow-xl shadow-black/5">
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Today</p>
            <p className="mt-1 text-xl font-semibold">Good morning</p>
            <ul className="mt-4 flex flex-col divide-y">
              {PREVIEW.map((t) => (
                <li key={t.title} className="flex items-center gap-3 py-3">
                  <span
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-full border-2',
                      t.done ? 'border-status-completed bg-status-completed text-white' : 'border-muted-foreground/50',
                    )}
                  >
                    {t.done && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate text-sm font-medium', t.done && 'text-muted-foreground line-through')}>
                      {t.title}
                    </span>
                    <span className="text-muted-foreground block truncate text-xs">{t.meta}</span>
                  </span>
                  <span className={cn('text-xs font-medium', t.tagClass)}>{t.tag}</span>
                </li>
              ))}
            </ul>
            <div className="bg-muted mt-3 flex items-center gap-3 rounded-2xl p-3">
              <BellRing className="size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Team meeting</p>
                <p className="text-muted-foreground text-xs">Due today at 09:00</p>
              </div>
              <span className="bg-background rounded-lg px-2.5 py-1 text-xs font-medium">Done</span>
            </div>
          </div>
        </section>

        {/* Features */}
        <section className="bg-card border-y" aria-labelledby="features-title">
          <div className="mx-auto max-w-5xl px-5 py-16">
            <h2 id="features-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
              Everything you need, nothing you don’t
            </h2>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <li key={title} className="bg-background rounded-2xl border p-5">
                  <Icon className="size-6" aria-hidden />
                  <h3 className="mt-3 font-semibold">{title}</h3>
                  <p className="text-muted-foreground mt-1 text-sm">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Install + privacy */}
        <section className="mx-auto grid max-w-5xl gap-4 px-5 py-16 md:grid-cols-2">
          <div className="rounded-2xl border p-6">
            <Smartphone className="size-6" aria-hidden />
            <h2 className="mt-3 text-lg font-semibold">Put it on your home screen</h2>
            <p className="text-muted-foreground mt-1 text-sm">
              After you sign up, install Taskflow so it opens like any other app.
            </p>
            <ul className="text-muted-foreground mt-3 flex flex-col gap-1.5 text-sm">
              <li>
                <strong className="text-foreground">Android & computer:</strong> tap Install in the app or your
                browser’s menu.
              </li>
              <li>
                <strong className="text-foreground">iPhone & iPad:</strong> in Safari, tap Share{' '}
                <Share className="inline size-4 align-text-bottom" aria-label="Share" /> then Add to Home Screen.
              </li>
            </ul>
          </div>
          <div className="rounded-2xl border p-6">
            <Lock className="size-6" aria-hidden />
            <h2 className="mt-3 text-lg font-semibold">Your tasks stay yours</h2>
            <p className="text-muted-foreground mt-1 text-sm">
              Only you can see your tasks: every account’s data is locked to that account. Your calendar link is
              private too, and you can replace it any time.
            </p>
          </div>
        </section>

        {/* Final call to action */}
        <section className="mx-auto max-w-5xl px-5 pb-20 text-center">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Ready for a calmer day?</h2>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link to="/register">
                Create your account <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/login">Log in</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="text-muted-foreground border-t py-6 text-center text-xs">Taskflow</footer>
    </div>
  )
}
