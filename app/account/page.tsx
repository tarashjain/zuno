import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import DisplayNameForm from '@/components/account/DisplayNameForm'
import { isMissingColumnError } from '@/lib/display-name'

export default async function AccountPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) {
    redirect('/auth/signin?callbackUrl=%2Faccount')
  }

  const email = session.user.email.trim().toLowerCase()
  let user: { email: string; displayName?: string | null } | null
  try {
    user = await prisma.user.findUnique({
      where: { email },
      select: { email: true, displayName: true },
    })
  } catch (err) {
    if (!isMissingColumnError(err)) throw err
    user = await prisma.user.findUnique({
      where: { email },
      select: { email: true },
    })
  }

  if (!user) {
    redirect('/auth/signin')
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-10 md:py-16">
      <div className="mb-8">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)] mb-2">Account</p>
        <h1 className="text-4xl font-black tracking-tighter mb-2">Your Profile</h1>
        <p className="text-[var(--muted)] text-base">
          Choose the display name shown across Zuno and in rooms you host.
        </p>
      </div>

      <DisplayNameForm email={user.email} initialDisplayName={user.displayName ?? null} />

      <div className="mt-6 flex items-center justify-between text-sm">
        <Link href="/history" className="text-[var(--muted)] font-semibold hover:text-[var(--accent)] transition-colors">
          📋 My Game History
        </Link>
        <Link href="/" className="text-[var(--accent)] font-bold hover:underline">
          ← Back to games
        </Link>
      </div>
    </div>
  )
}
