import { zodResolver } from '@hookform/resolvers/zod'
import { Check, Loader2, LocateFixed } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'

import { FormError } from '@/components/auth/FormError'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useUpdateProfile } from '@/hooks/useProfile'
import { profileSchema, type ProfileValues } from '@/lib/validation/auth-schemas'
import type { Profile } from '@/types/task'
import { friendlyMessage } from '@/utils/auth-errors'
import { detectTimeZone, formatTimeZone, listTimeZones } from '@/utils/timezone'

interface ProfileFormProps {
  profile: Profile
  email: string
}

interface ZoneOption {
  value: string
  label: string
}

// Building ~400 labels is slow-ish, so do it once per app session.
let zoneOptionsCache: ZoneOption[] | null = null
function getZoneOptions(): ZoneOption[] {
  if (!zoneOptionsCache) {
    const now = new Date()
    zoneOptionsCache = listTimeZones().map((tz) => ({ value: tz, label: formatTimeZone(tz, now) }))
  }
  return zoneOptionsCache
}

export function ProfileForm({ profile, email }: ProfileFormProps) {
  const update = useUpdateProfile()
  const [saved, setSaved] = useState(false)
  const [detected] = useState(detectTimeZone)

  const zones = useMemo(() => {
    const options = getZoneOptions()
    // Keep the saved value selectable even if this browser doesn't list it.
    return options.some((o) => o.value === profile.timezone)
      ? options
      : [{ value: profile.timezone, label: profile.timezone }, ...options]
  }, [profile.timezone])

  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    values: { fullName: profile.full_name ?? '', timezone: profile.timezone },
  })
  const { errors, isDirty, isSubmitting } = form.formState
  const timezone = useWatch({ control: form.control, name: 'timezone' })

  const onSubmit = form.handleSubmit(async (values) => {
    setSaved(false)
    try {
      await update.mutateAsync({ full_name: values.fullName, timezone: values.timezone })
      setSaved(true)
    } catch {
      // Shown below from update.error
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5 p-4">
      <FormField id="fullName" label="Full name" error={errors.fullName?.message}>
        <Input
          id="fullName"
          autoComplete="name"
          autoCapitalize="words"
          aria-invalid={!!errors.fullName}
          aria-describedby={errors.fullName ? 'fullName-error' : undefined}
          {...form.register('fullName', { onChange: () => setSaved(false) })}
        />
      </FormField>

      <FormField id="email" label="Email" hint="Your login email can't be changed here.">
        <Input id="email" value={email} readOnly disabled aria-describedby="email-hint" />
      </FormField>

      <FormField
        id="timezone"
        label="Time zone"
        error={errors.timezone?.message}
        hint="Used for due dates and reminder times."
        labelAction={
          timezone !== detected && (
            <button
              type="button"
              onClick={() => {
                form.setValue('timezone', detected, { shouldDirty: true, shouldValidate: true })
                setSaved(false)
              }}
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex items-center gap-1 rounded-sm text-xs outline-none focus-visible:ring-[3px]"
            >
              <LocateFixed className="size-3.5" aria-hidden />
              Use detected ({detected.replaceAll('_', ' ')})
            </button>
          )
        }
      >
        <NativeSelect
          id="timezone"
          aria-invalid={!!errors.timezone}
          aria-describedby={errors.timezone ? 'timezone-error' : 'timezone-hint'}
          {...form.register('timezone', { onChange: () => setSaved(false) })}
        >
          {zones.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </FormField>

      {update.isError && <FormError>{friendlyMessage(update.error)}</FormError>}

      <div className="flex items-center justify-end gap-3">
        <p aria-live="polite" className="text-muted-foreground flex items-center gap-1 text-sm">
          {saved && !isDirty && (
            <>
              <Check className="text-status-completed size-4" aria-hidden />
              Saved
            </>
          )}
        </p>
        <Button type="submit" disabled={!isDirty || isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          {isSubmitting ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}
