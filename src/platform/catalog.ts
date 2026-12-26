import { createInstance } from 'i18next';

// Each load owns its translator. Completing a request never changes another
// screen's language or mutates a previously returned translator.
export async function loadCatalog(locale: string, messages: Record<string, string>) {
  const instance = createInstance();
  const t = await instance.init({
    lng: locale,
    resources: { [locale]: { translation: messages } },
    fallbackLng: false,
    keySeparator: false,
    nsSeparator: false,
    returnEmptyString: false,
  });
  return { locale, t };
}
