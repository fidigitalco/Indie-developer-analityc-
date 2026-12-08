export interface Language {
  code: string
  /** Name in the language itself, so people can always find their own. */
  name: string
  /** BCP 47 locale used for number, currency and date formatting. */
  locale: string
  dir: 'ltr' | 'rtl'
}

export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English', locale: 'en-US', dir: 'ltr' },
  { code: 'az', name: 'Azərbaycan dili', locale: 'az-Latn-AZ', dir: 'ltr' },
  { code: 'tr', name: 'Türkçe', locale: 'tr-TR', dir: 'ltr' },
  { code: 'ru', name: 'Русский', locale: 'ru-RU', dir: 'ltr' },
  { code: 'uk', name: 'Українська', locale: 'uk-UA', dir: 'ltr' },
  { code: 'kk', name: 'Қазақ тілі', locale: 'kk-KZ', dir: 'ltr' },
  { code: 'uz', name: 'Oʻzbekcha', locale: 'uz-Latn-UZ', dir: 'ltr' },
  { code: 'es', name: 'Español', locale: 'es-ES', dir: 'ltr' },
  { code: 'pt', name: 'Português', locale: 'pt-BR', dir: 'ltr' },
  { code: 'fr', name: 'Français', locale: 'fr-FR', dir: 'ltr' },
  { code: 'de', name: 'Deutsch', locale: 'de-DE', dir: 'ltr' },
  { code: 'it', name: 'Italiano', locale: 'it-IT', dir: 'ltr' },
  { code: 'pl', name: 'Polski', locale: 'pl-PL', dir: 'ltr' },
  { code: 'ar', name: 'العربية', locale: 'ar', dir: 'rtl' },
  { code: 'fa', name: 'فارسی', locale: 'fa-IR', dir: 'rtl' },
  { code: 'hi', name: 'हिन्दी', locale: 'hi-IN', dir: 'ltr' },
  { code: 'zh', name: '中文（简体）', locale: 'zh-CN', dir: 'ltr' },
  { code: 'ja', name: '日本語', locale: 'ja-JP', dir: 'ltr' },
  { code: 'ko', name: '한국어', locale: 'ko-KR', dir: 'ltr' },
  { code: 'id', name: 'Bahasa Indonesia', locale: 'id-ID', dir: 'ltr' },
]

export const STORAGE_KEY = 'devpulse.lang'

export function findLanguage(code: string | null | undefined): Language | undefined {
  if (!code) return undefined
  const lower = code.toLowerCase()
  return LANGUAGES.find((l) => l.code === lower) ?? LANGUAGES.find((l) => l.code === lower.split(/[-_]/)[0])
}

/**
 * The language used on first visit: the first of the browser's preferred languages
 * that DevPulse supports. Once chosen (detected or picked), it is remembered.
 */
export function detectLanguage(): Language {
  try {
    const saved = findLanguage(localStorage.getItem(STORAGE_KEY))
    if (saved) return saved
  } catch {
    /* storage unavailable */
  }
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language]
  for (const p of preferred) {
    const match = findLanguage(p)
    if (match) return match
  }
  return LANGUAGES[0]
}
