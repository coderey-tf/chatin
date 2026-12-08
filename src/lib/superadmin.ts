export function isSuperadmin(user: { email?: string | null } | null): boolean {
  const raw = process.env.SUPERADMIN_EMAILS
  if (!raw || !user?.email) return false

  const allowedEmails = raw
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)

  return allowedEmails.includes(user.email.trim().toLowerCase())
}
