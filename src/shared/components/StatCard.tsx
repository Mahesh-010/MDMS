import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { translateCopy } from '../../i18n/translateCopy'
import './SharedUi.css'

export interface StatCardLink {
  label: string
  href: string
}

export interface StatCardProps {
  value: ReactNode
  label: string
  hint?: ReactNode
  link?: StatCardLink
}

export function StatCard({ value, label, hint, link }: StatCardProps) {
  useTranslation()
  return (
    <article className="stat-card">
      <p className="stat-card-label">{translateCopy(label)}</p>
      <p className="stat-card-value">{value}</p>
      {hint && <p className="stat-card-hint">{typeof hint === 'string' ? translateCopy(hint) : hint}</p>}
      {link && (
        <a className="stat-card-link" href={link.href}>
          {translateCopy(link.label)}
        </a>
      )}
    </article>
  )
}
