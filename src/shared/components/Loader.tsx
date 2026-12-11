import './SharedUi.css'
import { useTranslation } from 'react-i18next'
import { translateCopy } from '../../i18n/translateCopy'

export interface LoaderProps {
  label?: string
  size?: 'small' | 'medium' | 'large'
}

export function Loader({ label = 'Loading', size = 'medium' }: LoaderProps) {
  useTranslation()
  return (
    <div className={`ui-loader ui-loader--${size}`} role="status" aria-live="polite">
      <span className="ui-loader-spinner" aria-hidden="true" />
      <span>{translateCopy(label)}</span>
    </div>
  )
}
