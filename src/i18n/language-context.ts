import { createContext } from 'react'
import type { Language } from './types'

export interface LanguageContextValue {
  language: Language
  setLanguage: (language: Language) => void
  t: (text: string) => string
}

export const LanguageContext = createContext<LanguageContextValue | null>(null)
