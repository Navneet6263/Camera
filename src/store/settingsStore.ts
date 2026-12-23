import { create } from 'zustand';

import { readSetting, writeSetting } from '@/db/settingsRepo';
import i18n, { resolveLanguage, type LanguageSetting } from '@/i18n';

const KEY_LANGUAGE = 'language';
const KEY_PREFER_HEVC = 'preferHevc';

interface SettingsState {
  hydrated: boolean;
  language: LanguageSetting;
  preferHevc: boolean;
  hydrate: () => Promise<void>;
  setLanguage: (language: LanguageSetting) => Promise<void>;
  setPreferHevc: (value: boolean) => Promise<void>;
}

function parseLanguage(value: string | null): LanguageSetting {
  return value === 'en' || value === 'hi' ? value : 'system';
}

export const useSettingsStore = create<SettingsState>()((set) => ({
  hydrated: false,
  language: 'system',
  preferHevc: true,

  hydrate: async () => {
    const [language, preferHevc] = await Promise.all([
      readSetting(KEY_LANGUAGE),
      readSetting(KEY_PREFER_HEVC),
    ]);
    const lang = parseLanguage(language);
    await i18n.changeLanguage(resolveLanguage(lang));
    set({ hydrated: true, language: lang, preferHevc: preferHevc !== 'false' });
  },

  setLanguage: async (language) => {
    set({ language });
    await i18n.changeLanguage(resolveLanguage(language));
    await writeSetting(KEY_LANGUAGE, language);
  },

  setPreferHevc: async (value) => {
    set({ preferHevc: value });
    await writeSetting(KEY_PREFER_HEVC, String(value));
  },
}));
