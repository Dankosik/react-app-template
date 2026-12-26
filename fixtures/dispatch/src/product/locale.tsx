import { useQuery } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext, useLayoutEffect, useState } from 'react';
import { english } from './english';
import './locale.css';

const preference = 'dispatch.locale';
function initialLanguage() {
  try {
    return sessionStorage.getItem(preference) === 'de' ? 'de' : 'en';
  } catch {
    return 'en';
  }
}

type Copy = Omit<typeof english, 'language'> & { language: ReactNode };
const Locale = createContext<Copy>(english);

export function useLocale() {
  return useContext(Locale);
}

function LanguageProvider({ children }: { children: ReactNode }) {
  const [requested, choose] = useState(initialLanguage);
  const german = useQuery({
    queryKey: ['dispatch', 'messages', 'de'],
    queryFn: async () => (await import('./de')).default,
    enabled: requested === 'de',
    networkMode: 'always',
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const catalog = requested === 'de' ? german.data : undefined;
  const locale = catalog?.locale ?? english.locale;
  const t: Copy['t'] = catalog?.t ?? english.t;
  const failed = requested === 'de' && german.isError;
  useLayoutEffect(() => {
    document.documentElement.lang = locale;
    document.title = `${t('Work orders')} · Dispatch`;
    try {
      if (locale === 'de') sessionStorage.setItem(preference, locale);
      else if (requested === 'en' || failed) sessionStorage.removeItem(preference);
    } catch {
      // The current page still works when storage is disabled.
    }
  }, [locale, requested, failed, t]);

  const language = (
    <div className="language">
      <label>
        {t('Language')}{' '}
        <select
          value={failed ? 'en' : requested}
          onChange={event => {
            if (failed && event.target.value === 'de') void german.refetch();
            else choose(event.target.value === 'de' ? 'de' : 'en');
          }}
        >
          <option value="en" lang="en">
            English
          </option>
          <option value="de" lang="de">
            Deutsch
          </option>
        </select>
      </label>
      {requested === 'de' && german.isFetching && <p role="status">Loading German…</p>}
      {failed && <p role="alert">Couldn’t load German. Using English. Save your work before reloading.</p>}
    </div>
  );
  const pagination: Copy['pagination'] = values => {
    const defaultValue = english.pagination(values);
    if (!catalog) return defaultValue;
    return catalog.t(values.outOfRange ? 'Page unavailable' : 'Queue pagination', {
      ...values,
      total: values.count.toLocaleString(locale),
      defaultValue,
    });
  };
  const goToPage = (page: number) => catalog?.t('Go to page {{page}}', { page }) ?? english.goToPage(page);
  return <Locale value={{ t, locale, pagination, goToPage, language }}>{children}</Locale>;
}

export const localeOptions = { Wrap: LanguageProvider };
