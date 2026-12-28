import { SourceLangCode } from './languages';

export type FreeLibrarySource =
  | 'offline'
  | 'gutenberg'
  | 'wikisource'
  | 'wikipedia'
  | 'openlibrary'
  | 'poetry';

export interface FreeLibraryItem {
  id: string;
  source: FreeLibrarySource;
  title: string;
  author: string;
  lang: string;
  meta: string;
}

export interface FreeLibraryLanguageOption {
  code: string;
  labelEn: string;
  labelGu: string;
  labelHi: string;
  sourceLang: SourceLangCode;
}

export const FREE_LIBRARY_LANGUAGES: FreeLibraryLanguageOption[] = [
  { code: 'en', labelEn: 'English', labelGu: 'અંગ્રેજી', labelHi: 'इंग्लिश', sourceLang: 'en' },
  { code: 'hi', labelEn: 'Hindi', labelGu: 'હિન્દી', labelHi: 'हिंदी', sourceLang: 'hi' },
  { code: 'sa', labelEn: 'Sanskrit', labelGu: 'સંસ્કૃત', labelHi: 'संस्कृत', sourceLang: 'sa' },
  { code: 'mr', labelEn: 'Marathi', labelGu: 'મરાઠી', labelHi: 'मराठी', sourceLang: 'mr' },
  { code: 'ne', labelEn: 'Nepali', labelGu: 'નેપાળી', labelHi: 'नेपाली', sourceLang: 'ne' },
  { code: 'es', labelEn: 'Spanish', labelGu: 'સ્પેનિશ', labelHi: 'स्पैनिश', sourceLang: 'es' },
  { code: 'fr', labelEn: 'French', labelGu: 'ફ્રેન્ચ', labelHi: 'फ़्रेंच', sourceLang: 'fr' },
  { code: 'de', labelEn: 'German', labelGu: 'જર્મન', labelHi: 'जर्मन', sourceLang: 'de' },
  { code: 'ru', labelEn: 'Russian', labelGu: 'રશિયન', labelHi: 'रूसी', sourceLang: 'ru' },
  { code: 'ar', labelEn: 'Arabic', labelGu: 'અરબી', labelHi: 'अरबी', sourceLang: 'ar' },
  { code: 'ja', labelEn: 'Japanese', labelGu: 'જાપાની', labelHi: 'जापानी', sourceLang: 'ja' },
];

export function mapLibLangToSourceLang(code: string): SourceLangCode {
  const match = FREE_LIBRARY_LANGUAGES.find((l) => l.code === code.toLowerCase());
  return match ? match.sourceLang : 'en';
}

export async function searchFreeLibrary(
  source: Exclude<FreeLibrarySource, 'offline'>,
  query: string,
  lang: string
): Promise<FreeLibraryItem[]> {
  const params = new URLSearchParams({
    source,
    lang,
    q: query.trim(),
  });
  const resp = await fetch(`/api/library/search?${params.toString()}`);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as { items?: FreeLibraryItem[] };
  return Array.isArray(data.items) ? data.items : [];
}

export async function fetchFreeLibraryText(
  item: FreeLibraryItem
): Promise<{ text: string; title: string; truncated?: boolean }> {
  const params = new URLSearchParams({
    source: item.source,
    lang: item.lang || 'en',
    id: item.id,
  });
  const resp = await fetch(`/api/library/text?${params.toString()}`);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as { text?: string; title?: string; truncated?: boolean };
  const text = (data.text || '').trim();
  if (!text) {
    throw new Error('Empty text');
  }
  return {
    text,
    title: data.title || item.title,
    truncated: data.truncated,
  };
}
