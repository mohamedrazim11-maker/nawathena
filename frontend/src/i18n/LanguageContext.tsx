import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { translate } from './translations'
import { LanguageContext } from './language-context'
import type { Language } from './types'

const LANGUAGE_STORAGE_KEY = 'nawathena-language'

function getStoredLanguage(): Language {
  const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY)
  return stored === 'si' || stored === 'ta' ? stored : 'en'
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(getStoredLanguage)
  const languageRef = useRef(language)

  const setLanguage = useCallback((nextLanguage: Language) => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage)
    languageRef.current = nextLanguage
    setLanguageState(nextLanguage)
  }, [])
  const translateCurrentLanguage = useCallback(
    (text: string) => translate(languageRef.current, text),
    [],
  )

  useEffect(() => {
    document.documentElement.lang =
      language === 'si' ? 'si-LK' : language === 'ta' ? 'ta-LK' : 'en-LK'
  }, [language])

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      t: translateCurrentLanguage,
    }),
    [language, setLanguage, translateCurrentLanguage],
  )

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}
