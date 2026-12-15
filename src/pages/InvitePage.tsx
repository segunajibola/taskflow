import { useQuery } from '@tanstack/react-query'
import { Loader2, UserPlus, Users } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { AuthLayout } from '@/components/auth/AuthLayout'
import { TextLink } from '@/components/auth/TextLink'
import { FullScreenLoader } from '@/components/layout/FullScreenLoader'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'
import { useAcceptInvite } from '@/hooks/usePeople'
import { useToast } from '@/hooks/useToast'
import { peopleService, pendingInvite } from '@/services/people.service'
import { friendlyMessage } from '@/utils/auth-errors'

const PROBLEMS = {
  not_found: { title: 'This invite link isn’t valid', text: 'Check you copied the whole link, or ask for a new one.' },
  used: { title: 'This invite has already been used', text: 'Each link works once. Ask for a new one.' },
  expired: { title: 'This invite has expired', text: 'Links last 7 days. Ask for a new one.' },
} as const

/** /invite/:token, opened from a shared invite link. */
export default function InvitePage() {
  const { token = '' } = useParams()
  const auth = useAuth()
  const signedIn = auth.user !== null
  const navigate = useNavigate()
  const accept = useAcceptInvite()
  const { toast } = useToast()

  const info = useQuery({
    queryKey: ['invite', token, signedIn],
    queryFn: () => peopleService.inviteInfo(token),
    enabled: !auth.loading,
    retry: 1,
  })
  const status = info.data?.status
  const name = info.data?.inviterName ?? 'Someone'

  // Remember it while they sign up / log in; forget it once it's settled.
  useEffect(() => {
    if (!status) return
    if (!signedIn && status === 'ok') pendingInvite.set(token)
    else if (status !== 'ok') pendingInvite.clear()
  }, [status, signedIn, token])

  if (auth.loading || info.isPending) return <FullScreenLoader />

  if (info.isError) {
    return (
      <AuthLayout title="Couldn’t open the invite" description={friendlyMessage(info.error)} footer={<TextLink to="/">Go to Taskflow</TextLink>}>
        <Button className="w-full" onClick={() => void info.refetch()}>
          Try again
        </Button>
      </AuthLayout>
    )
  }

  if (status === 'not_found' || status === 'used' || status === 'expired') {
    const p = PROBLEMS[status]
    return (
      <AuthLayout title={p.title} description={p.text} footer={<TextLink to="/">Go to Taskflow</TextLink>}>
        {null}
      </AuthLayout>
    )
  }

  if (!signedIn) {
    return (
      <AuthLayout
        title={`${name} invited you to Taskflow`}
        description="Connect so you can send each other tasks and reminders."
        footer={<TextLink to="/welcome">What is Taskflow?</TextLink>}
      >
        <div className="flex flex-col gap-3">
          <Button asChild size="lg">
            <Link to="/register">
              <UserPlus aria-hidden /> Create an account
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/login">I have an account</Link>
          </Button>
          <p className="text-muted-foreground text-center text-xs">Then tap Connect to link up with {name}.</p>
        </div>
      </AuthLayout>
    )
  }

  if (status === 'own') {
    return (
      <AuthLayout title="This is your own invite link" description="Send it to someone else so they can connect with you." footer={<TextLink to="/people">Go to People</TextLink>}>
        {null}
      </AuthLayout>
    )
  }

  if (status === 'connected') {
    return (
      <AuthLayout title={`You’re already connected with ${name}`} footer={null}>
        <Button asChild className="w-full">
          <Link to="/people">
            <Users aria-hidden /> Go to People
          </Link>
        </Button>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title={`Connect with ${name}?`}
      description={`You’ll be able to send each other tasks. ${name} will see whether the tasks they send you are done, but nothing else on your list.`}
      footer={null}
    >
      <div className="flex flex-col gap-3">
        <Button
          size="lg"
          disabled={accept.isPending}
          onClick={() =>
            accept.mutate(token, {
              onSuccess: (r) => {
                pendingInvite.clear()
                toast({ title: `You’re connected with ${r.name}` })
                navigate('/people', { replace: true })
              },
              onError: (err) => toast({ title: 'Couldn’t connect', description: err.message, variant: 'error' }),
            })
          }
        >
          {accept.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
          Connect
        </Button>
        <Button
          size="lg"
          variant="outline"
          onClick={() => {
            pendingInvite.clear()
            navigate('/dashboard', { replace: true })
          }}
        >
          Not now
        </Button>
      </div>
    </AuthLayout>
  )
}
