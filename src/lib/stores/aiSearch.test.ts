import { describe, it, expect, beforeEach, vi } from 'vitest';
import { get } from 'svelte/store';

vi.mock('$app/environment', () => ({ browser: true }));

import { aiSearch, emptyAiSearch, rememberImport } from './aiSearch';

const result = { title: 'Pasta', url: 'https://jumbo.com/r/1', snippet: '', source: 'jumbo.com' };

beforeEach(() => {
	sessionStorage.clear();
	aiSearch.restore();
});

describe('onthouden van de AI-zoekopdracht', () => {
	it('begint leeg', () => {
		expect(get(aiSearch)).toEqual(emptyAiSearch);
	});

	it('bewaart voorwaarden en resultaten en zet ze terug na opnieuw laden', () => {
		aiSearch.set({ ...emptyAiSearch, ingredients: 'courgette', maxCookTime: 30, results: [result] });
		aiSearch.set(emptyAiSearch); // de pagina wordt opnieuw opgebouwd...
		sessionStorage.setItem('aiSearch', JSON.stringify({ ...emptyAiSearch, ingredients: 'courgette', maxCookTime: 30, results: [result] }));
		aiSearch.restore();
		expect(get(aiSearch)).toMatchObject({ ingredients: 'courgette', maxCookTime: 30, results: [result] });
	});

	it('schrijft elke wijziging weg', () => {
		aiSearch.update((s) => ({ ...s, wishes: 'vegetarisch' }));
		expect(JSON.parse(sessionStorage.getItem('aiSearch') ?? '{}').wishes).toBe('vegetarisch');
	});

	it('onthoudt welk resultaat als welk recept is geïmporteerd', () => {
		rememberImport(result.url, 'recept-1');
		expect(get(aiSearch).imported).toEqual({ [result.url]: 'recept-1' });
		expect(JSON.parse(sessionStorage.getItem('aiSearch') ?? '{}').imported).toEqual({ [result.url]: 'recept-1' });
	});

	it('kapotte opslag geeft een lege zoekopdracht', () => {
		sessionStorage.setItem('aiSearch', '{kapot');
		aiSearch.restore();
		expect(get(aiSearch)).toEqual(emptyAiSearch);
	});
});
