import { type NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import { compare } from 'bcryptjs'
import prisma from '@/lib/db'
import { checkRateLimit, getClientIp, resetRateLimit } from '@/lib/rate-limit'
import { isMissingColumnError, resolveUserDisplayName } from '@/lib/display-name'

const MAX_EMAIL_LENGTH = 254
const MAX_PASSWORD_LENGTH = 128
const LOGIN_EMAIL_LIMIT = { limit: 15, windowMs: 15 * 60 * 1000 }
const LOGIN_IP_LIMIT = { limit: 30, windowMs: 15 * 60 * 1000 }
// Precomputed valid bcrypt hash used to equalize response timing when an account does not exist.
const DUMMY_PASSWORD_HASH = '$2a$12$R9h7cIPz0gi.URNNX3kh2OpST9/PgBkqquzi.Ss7KIUgO2t0jWMUW'

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials.password) return null

        const email = credentials.email.trim().toLowerCase()
        const password = credentials.password
        if (!email || email.length > MAX_EMAIL_LENGTH || password.length > MAX_PASSWORD_LENGTH) return null

        const ip = getClientIp(req?.headers)
        if (!checkRateLimit(`auth:login:ip:${ip}`, LOGIN_IP_LIMIT).ok) return null

        const emailKey = `auth:login:email:${email}`
        if (!checkRateLimit(emailKey, LOGIN_EMAIL_LIMIT).ok) return null

        let user: { id: string; email: string; displayName?: string | null; passwordHash: string } | null
        try {
          user = await prisma.user.findUnique({
            where: { email },
            select: { id: true, email: true, displayName: true, passwordHash: true },
          })
        } catch (err) {
          if (!isMissingColumnError(err)) throw err
          user = await prisma.user.findUnique({
            where: { email },
            select: { id: true, email: true, passwordHash: true },
          })
        }
        const passwordValid = await compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH)
        if (!user || !passwordValid) return null

        resetRateLimit(emailKey)
        return {
          id: user.id,
          name: resolveUserDisplayName(user.displayName, user.email),
          email: user.email,
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        token.name = user.name
        token.email = user.email
      } else if (trigger === 'update' && typeof token.email === 'string') {
        try {
          const current = await prisma.user.findUnique({
            where: { email: token.email.trim().toLowerCase() },
            select: { displayName: true, email: true },
          })
          if (current) {
            token.name = resolveUserDisplayName(current.displayName, current.email)
          }
        } catch (err) {
          if (!isMissingColumnError(err)) throw err
        }
      }
      return token
    },
    async session({ session, token }) {
      if (session.user && typeof token.name === 'string') {
        session.user.name = token.name
      }
      return session
    },
  },
  pages: {
    signIn: '/auth/signin',
  },
  session: {
    strategy: 'jwt',
  },
  secret: process.env.NEXTAUTH_SECRET,
}
