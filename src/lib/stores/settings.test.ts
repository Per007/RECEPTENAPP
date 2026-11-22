import { describe, it, expect, beforeEach, vi } from 'vitest';
import { get } from 'svelte/store';

vi.mock('$app/environment', () => ({ browser: true }));

import { settings } from './settings';
import { DEFAULT_AI_SOURCES } from '$lib/api/types';

beforeEach(() => {
	localStorage.clear();
	settings.init();
});

describe('instellingen voor AI-zoeken', () => {
	it('staat standaard uit, met de standaardbronnen', () => {
		expect(get(settings).aiSearch).toBe(false);
		expect(get(settings).aiSources).toEqual(DEFAULT_AI_SOURCES);
	});

	it('oude opgeslagen instellingen krijgen de nieuwe standaardwaarden', () => {
		localStorage.setItem('settings', JSON.stringify({ hideWhatsappShare: true }));
		settings.init();
		expect(get(settings)).toMatchObject({ hideWhatsappShare: true, aiSearch: false, aiSources: DEFAULT_AI_SOURCES });
	});

	it('aanzetten en bronnen bewaren gaat naar de opslag', () => {
		settings.toggleAiSearch();
		settings.setAiSources(['ah.nl']);
		expect(JSON.parse(localStorage.getItem('settings') ?? '{}')).toMatchObject({ aiSearch: true, aiSources: ['ah.nl'] });
	});

	it('een kapotte bronnenlijst in de opslag valt terug op de standaard', () => {
		localStorage.setItem('settings', JSON.stringify({ aiSources: 'ah.nl' }));
		settings.init();
		expect(get(settings).aiSources).toEqual(DEFAULT_AI_SOURCES);
	});
});
