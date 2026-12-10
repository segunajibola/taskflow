// Task form validation. Relative imports so it can be unit-tested with Node.
import { z } from 'zod'

import { REPEAT_RULES } from '../../types/task.ts'

const dayKeyRe = /^\d{4}-\d{2}-\d{2}$/
const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/

export const reminderEntrySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('offset'), minutes: z.number().int().min(0).max(60 * 24 * 30) }),
  z.object({
    type: z.literal('absolute'),
    date: z.string().regex(dayKeyRe, 'Choose a date'),
    time: z.string().regex(timeRe, 'Choose a time'),
  }),
])
export type ReminderEntry = z.infer<typeof reminderEntrySchema>

export const taskFormSchema = z
  .object({
    title: z.string().trim().min(1, 'Give the task a title').max(200, 'Keep the title under 200 characters'),
    description: z.string().max(5000, 'Keep notes under 5,000 characters'),
    priority: z.enum(['low', 'medium', 'high', 'urgent']),
    /** '' = none, '__new' = create one from newCategoryName, otherwise a category id */
    categoryId: z.string(),
    newCategoryName: z.string().trim().max(50, 'Keep category names under 50 characters'),
    dueDate: z.union([z.literal(''), z.string().regex(dayKeyRe, 'Choose a valid date')]),
    dueTime: z.union([z.literal(''), z.string().regex(timeRe, 'Choose a valid time')]),
    repeatRule: z.union([z.literal(''), z.enum(REPEAT_RULES)]),
    reminders: z.array(reminderEntrySchema).max(10, 'Up to 10 reminders per task'),
  })
  .superRefine((v, ctx) => {
    if (v.categoryId === '__new' && v.newCategoryName.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['newCategoryName'], message: 'Name the new category' })
    }
    if (v.dueTime && !v.dueDate) {
      ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'Pick a date for this time' })
    }
    if (v.repeatRule && !v.dueDate) {
      ctx.addIssue({ code: 'custom', path: ['repeatRule'], message: 'Repeating tasks need a due date' })
    }
    if (!v.dueDate && v.reminders.some((r) => r.type === 'offset')) {
      ctx.addIssue({
        code: 'custom',
        path: ['reminders'],
        message: 'Reminders relative to the deadline need a due date',
      })
    }
  })

export type TaskFormValues = z.infer<typeof taskFormSchema>

export const categoryNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name')
  .max(50, 'Keep it under 50 characters')
