import { useTranslation } from 'react-i18next'

interface LocalizedTextProps {
  text: string
}

export function LocalizedText({ text }: LocalizedTextProps) {
  const { t } = useTranslation()
  return t(`copy.${text}`, { defaultValue: text })
}
