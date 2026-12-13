import { format, formatDistanceToNow } from 'date-fns'
import type {
  AccountType,
  NotificationPriority,
  NotificationType,
  ReactionLabel,
  ReportStatus,
} from '@/api/types'

function parseDate(value: string): Date {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? new Date() : date
}

export function formatDate(value: string): string {
  return format(parseDate(value), 'MMM d, yyyy')
}

export function formatDateTime(value: string): string {
  return format(parseDate(value), 'MMM d, yyyy, HH:mm')
}

export function formatRelative(value: string): string {
  return formatDistanceToNow(parseDate(value), { addSuffix: true })
}

export function formatForInput(value: string | null): string {
  if (!value) return ''
  const date = parseDate(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function retryAfterText(seconds: number | null): string {
  if (seconds === null || seconds < 0) return ''
  if (seconds < 60) return `Try again in ${seconds}s.`
  const minutes = Math.ceil(seconds / 60)
  return `Try again in ${minutes} min.`
}

export function accountTypeLabel(type: AccountType): string {
  switch (type) {
    case 'admin':
      return 'Admin'
    case 'dev':
      return 'Developer'
    default:
      return 'Regular account'
  }
}

export function notificationTypeLabel(type: NotificationType): string {
  switch (type) {
    case 'error':
      return 'Error'
    case 'warning':
      return 'Warning'
    case 'admin_message':
      return 'Admin message'
    default:
      return 'Message'
  }
}

export function priorityLabel(priority: NotificationPriority): string {
  switch (priority) {
    case 'high':
      return 'High'
    case 'low':
      return 'Low'
    default:
      return 'Medium'
  }
}

export function reportStatusLabel(status: ReportStatus): string {
  switch (status) {
    case 'dismissed':
      return 'Dismissed'
    case 'resolved':
      return 'Resolved'
    default:
      return 'Open'
  }
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural
}

export const REACTION_LABELS: { value: ReactionLabel; label: string }[] = [
  { value: 'shared_experience', label: 'Shared experience' },
  { value: 'understand_you', label: 'I understand you' },
  { value: 'different_perspective', label: 'Different perspective' },
  { value: 'have_a_question', label: 'Have a question' },
]

export function reactionLabelText(label: ReactionLabel | null): string {
  if (!label) return ''
  return REACTION_LABELS.find((entry) => entry.value === label)?.label ?? label
}
