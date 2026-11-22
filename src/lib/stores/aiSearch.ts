// De laatste AI-zoekopdracht (voorwaarden, resultaten, wat al is geïmporteerd), zodat je na het
// importeren van een recept terug kunt naar de resultaten. Bewaard in sessionStorage: zolang het
// tabblad of de app open is, niet tussen apparaten.
import { writable } from 'svelte/store';
import { browser } from '$app/environment';
import type { AiSearchResult } from '$lib/api/types';
import type { RecipeCategory } from '$lib/db/types';

export interface AiSearchState {
	ingredients: string;
	category: RecipeCategory | '';
	maxCookTime?: number;
	servings?: number;
	wishes: string;
	/** null = nog niet gezocht. */
	results: AiSearchResult[] | null;
	/** Url van het resultaat → id van het geïmporteerde recept. */
	imported: Record<string, string>;
}

export const emptyAiSearch: AiSearchState = {
	ingredients: '',
	category: '',
	wishes: '',
	results: null,
	imported: {}
};

const KEY = 'aiSearch';

function read(): AiSearchState {
	if (!browser) return emptyAiSearch;
	try {
		const stored = sessionStorage.getItem(KEY);
		if (!stored) return emptyAiSearch;
		const parsed = JSON.parse(stored);
		if (typeof parsed !== 'object' || parsed === null) return emptyAiSearch;
		return {
			...emptyAiSearch,
			...parsed,
			results: Array.isArray(parsed.results) ? parsed.results : null,
			imported: typeof parsed.imported === 'object' && parsed.imported !== null ? parsed.imported : {}
		};
	} catch {
		return emptyAiSearch;
	}
}

function write(state: AiSearchState): void {
	if (!browser) return;
	try {
		sessionStorage.setItem(KEY, JSON.stringify(state));
	} catch {
		// Opslag vol of geblokkeerd: dan onthouden we het alleen in het geheugen.
	}
}

function createAiSearchStore() {
	const store = writable<AiSearchState>(read());
	return {
		subscribe: store.subscribe,
		set: (state: AiSearchState) => {
			write(state);
			store.set(state);
		},
		update: (fn: (state: AiSearchState) => AiSearchState) =>
			store.update((state) => {
				const next = fn(state);
				write(next);
				return next;
			}),
		/** Leest de opgeslagen zoekopdracht opnieuw in. */
		restore: () => store.set(read())
	};
}

export const aiSearch = createAiSearchStore();

/** Onthoudt dat dit resultaat als dit recept is geïmporteerd. */
export function rememberImport(url: string, recipeId: string): void {
	aiSearch.update((state) => ({ ...state, imported: { ...state.imported, [url]: recipeId } }));
}
