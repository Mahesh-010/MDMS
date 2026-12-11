import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { translateCopy } from '../../i18n/translateCopy'
import './SharedUi.css'

export interface EmptyStateProps {
  title: string
  description?: string
  action?: ReactNode
  icon?: ReactNode
}

export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  useTranslation()
  const titleId = useId()

  return (
    <section className="empty-state" aria-labelledby={titleId}>
      {icon && <div className="empty-state-icon" aria-hidden="true">{icon}</div>}
      <h2 id={titleId}>{translateCopy(title)}</h2>
      {description && <p>{translateCopy(description)}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </section>
  )
}
