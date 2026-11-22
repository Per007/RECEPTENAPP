import { writable } from 'svelte/store';
import { browser } from '$app/environment';
import { DEFAULT_AI_SOURCES } from '$lib/api/types';

export interface Settings {
    hideWhatsappShare: boolean;
    /** Recepten zoeken met AI (GreenPT) aan of uit. */
    aiSearch: boolean;
    /** De receptsites waarop gezocht wordt (domeinen). */
    aiSources: string[];
}

const defaultSettings: Settings = {
    hideWhatsappShare: false,
    aiSearch: false,
    aiSources: DEFAULT_AI_SOURCES
};

/** Neemt alleen opgeslagen waarden over die het juiste soort hebben. */
function fromStorage(parsed: Record<string, unknown>): Settings {
    const result = { ...defaultSettings };
    if (typeof parsed.hideWhatsappShare === 'boolean') result.hideWhatsappShare = parsed.hideWhatsappShare;
    if (typeof parsed.aiSearch === 'boolean') result.aiSearch = parsed.aiSearch;
    if (Array.isArray(parsed.aiSources) && parsed.aiSources.every((s) => typeof s === 'string')) {
        result.aiSources = parsed.aiSources;
    }
    return result;
}

function createSettingsStore() {
    const { subscribe, set, update } = writable<Settings>(defaultSettings);

    const change = (fn: (s: Settings) => Settings) =>
        update((s) => {
            const newSettings = fn(s);
            if (browser) {
                localStorage.setItem('settings', JSON.stringify(newSettings));
            }
            return newSettings;
        });

    return {
        subscribe,
        init: () => {
            if (!browser) return;

            const stored = localStorage.getItem('settings');
            if (!stored) {
                set(defaultSettings);
                return;
            }
            try {
                const parsed = JSON.parse(stored);
                set(typeof parsed === 'object' && parsed !== null ? fromStorage(parsed) : defaultSettings);
            } catch (e) {
                console.error('Error parsing settings:', e);
            }
        },
        toggleWhatsappShare: () => change((s) => ({ ...s, hideWhatsappShare: !s.hideWhatsappShare })),
        toggleAiSearch: () => change((s) => ({ ...s, aiSearch: !s.aiSearch })),
        setAiSources: (sources: string[]) => change((s) => ({ ...s, aiSources: sources }))
    };
}

export const settings = createSettingsStore();
