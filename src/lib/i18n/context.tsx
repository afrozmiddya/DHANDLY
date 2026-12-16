"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getTranslation, type SupportedLanguage, type TranslationDictionary } from "./translations";

interface LanguageContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: TranslationDictionary;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: "en",
  setLanguage: () => {},
  t: getTranslation("en"),
});

function getStorageKey(userId?: string): string {
  return userId ? `dhandly_lang_${userId}` : "dhandly_lang_default";
}

export function LanguageProvider({
  userId,
  defaultLanguage = "en",
  children,
}: {
  userId?: string;
  defaultLanguage?: SupportedLanguage;
  children: React.ReactNode;
}) {
  const [language, setLanguageState] = useState<SupportedLanguage>(defaultLanguage);

  useEffect(() => {
    let cancelled = false;
    try {
      const saved = window.localStorage.getItem(getStorageKey(userId));
      if (saved === "en" || saved === "bn" || saved === "hi") {
        setLanguageState(saved);
      }
    } catch {
      // Ignore storage access errors
    }

    fetch("/api/user/language")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { language?: string; source?: string } | null) => {
        if (cancelled || !data || data.source !== "database") return;
        if (data.language === "en" || data.language === "bn" || data.language === "hi") {
          setLanguageState(data.language);
          try {
            window.localStorage.setItem(getStorageKey(userId), data.language);
          } catch {
            // Ignore
          }
        }
      })
      .catch(() => {
        // Offline / unauthenticated fallback
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const setLanguage = useCallback(
    (lang: SupportedLanguage) => {
      setLanguageState(lang);
      try {
        window.localStorage.setItem(getStorageKey(userId), lang);
        document.cookie = `dhandly_lang=${lang}; path=/; max-age=31536000; SameSite=Lax`;
      } catch {
        // Ignore storage access errors
      }
      fetch("/api/user/language", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: lang }),
      }).catch(() => {
        // Ignore network errors
      });
    },
    [userId]
  );

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t: getTranslation(language) }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
