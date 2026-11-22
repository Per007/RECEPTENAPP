import { describe, it, expect, vi } from 'vitest';
import type { Env } from '../index';
import { api, newBook } from '../test-helpers';
import { aiRecipe, aiSearch, aiStatus, buildQuery, parseCriteria } from './handlers';
import { parseJsonObject } from './greenpt';

const env = { GREENPT_API_KEY: 'test-key' } as unknown as Env;
const noKey = {} as unknown as Env;
const sources = ['ah.nl', 'jumbo.com'];

const post = (body: unknown) =>
	new Request('https://example.com/api/ai/x', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});

const jsonResponse = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

const recipePage = `<script type="application/ld+json">${JSON.stringify({
	'@type': 'Recipe',
	name: 'Courgettepasta',
	recipeIngredient: ['300 g pasta', '1 courgette'],
	recipeInstructions: [{ '@type': 'HowToStep', text: 'Kook.' }, { '@type': 'HowToStep', text: 'Bak.' }],
	recipeYield: '4',
	totalTime: 'PT25M'
})}</script>`;

/** Nagebootste fetch: kiest een antwoord op basis van de url en onthoudt de aanroepen. */
function fakeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
	return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init));
}

describe('status', () => {
	it('meldt of er een sleutel is', async () => {
		expect(await aiStatus(env).json()).toEqual({ available: true });
		expect(await aiStatus(noKey).json()).toEqual({ available: false });
	});

	it('vraagt een geldige code', async () => {
		expect((await api('/api/ai/status')).status).toBe(401);
		const code = await newBook();
		expect((await api('/api/ai/status', { code })).status).toBe(200);
	});
});

describe('voorwaarden en zoekvraag', () => {
	it('neemt alleen bruikbare voorwaarden over', () => {
		expect(parseCriteria({ ingredients: ' feta ', category: 'soep', maxCookTime: 30, servings: 0, wishes: 7 })).toEqual({
			ingredients: 'feta',
			category: 'soep',
			maxCookTime: 30
		});
		expect(parseCriteria({ category: 'onzin' })).toBeNull();
		expect(parseCriteria(null)).toBeNull();
	});

	it('bouwt een zoekvraag per bron', () => {
		expect(buildQuery({ ingredients: 'courgette, feta', category: 'hoofdgerecht', maxCookTime: 30, servings: 4, wishes: 'vegetarisch' }, 'ah.nl')).toBe(
			'hoofdgerecht courgette, feta vegetarisch max 30 minuten 4 personen recept ah.nl'
		);
	});
});

describe('zoeken', () => {
	it('zonder sleutel: niet beschikbaar', async () => {
		const response = await aiSearch(post({ criteria: { ingredients: 'feta' }, sources }), noKey);
		expect(response.status).toBe(503);
	});

	it('weigert een verzoek zonder voorwaarden of bronnen', async () => {
		const fetchFn = fakeFetch(() => jsonResponse({ results: [] }));
		expect((await aiSearch(post({ criteria: {}, sources }), env, fetchFn)).status).toBe(400);
		expect((await aiSearch(post({ criteria: { ingredients: 'feta' } }), env, fetchFn)).status).toBe(400);
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it('zoekt per bron en houdt alleen resultaten van de bronnenlijst, zonder dubbelen', async () => {
		const fetchFn = fakeFetch((_url, init) => {
			const { query } = JSON.parse(String(init?.body)) as { query: string };
			if (query.endsWith('recept ah.nl')) {
				return jsonResponse({
					results: [
						{ title: 'Pasta AH', link: 'https://www.ah.nl/allerhande/recept/1', snippet: 'lekker', relevant_content: 'tekst' },
						{ title: 'Pasta AH dubbel', link: 'https://www.ah.nl/allerhande/recept/1#top', snippet: '' },
						{ title: 'Elders', link: 'https://evilah.nl/recept', snippet: '' },
						{ title: 'Andere bron', link: 'https://www.jumbo.com/recepten/9', snippet: '' }
					]
				});
			}
			return jsonResponse({ results: [{ title: 'Pasta Jumbo', link: 'https://www.jumbo.com/recepten/2', snippet: 's' }] });
		});
		const response = await aiSearch(post({ criteria: { ingredients: 'pasta' }, sources }), env, fetchFn);
		expect(response.status).toBe(200);
		const { results } = (await response.json()) as { results: unknown[] };
		expect(results).toEqual([
			{ title: 'Pasta AH', url: 'https://www.ah.nl/allerhande/recept/1', snippet: 'lekker', source: 'ah.nl', content: 'tekst' },
			{ title: 'Pasta Jumbo', url: 'https://www.jumbo.com/recepten/2', snippet: 's', source: 'jumbo.com' }
		]);
		expect(fetchFn).toHaveBeenCalledTimes(2);
		const [url, init] = fetchFn.mock.calls[0];
		expect(String(url)).toBe('https://api.greenpt.ai/v1/tools/websearch');
		expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-key');
	});

	it('hooguit 4 per bron en 10 in totaal, om en om per bron', async () => {
		const three = ['ah.nl', 'jumbo.com', 'smulweb.nl'];
		const fetchFn = fakeFetch((_url, init) => {
			const source = three.find((s) => String(init?.body).includes(`recept ${s}`))!;
			return jsonResponse({
				results: Array.from({ length: 8 }, (_, i) => ({ title: `R${i}`, link: `https://${source}/r/${i}`, snippet: '' }))
			});
		});
		const { results } = (await (await aiSearch(post({ criteria: { ingredients: 'x' }, sources: three }), env, fetchFn)).json()) as {
			results: { source: string }[];
		};
		expect(results).toHaveLength(10);
		expect(results.slice(0, 3).map((r) => r.source)).toEqual(three);
		expect(results.filter((r) => r.source === 'ah.nl')).toHaveLength(4);
	});

	it('GreenPT-fout bij alle bronnen: 502', async () => {
		const fetchFn = fakeFetch(() => new Response('kapot', { status: 500 }));
		vi.spyOn(console, 'error').mockImplementation(() => {});
		expect((await aiSearch(post({ criteria: { ingredients: 'x' }, sources }), env, fetchFn)).status).toBe(502);
	});
});

describe('recept ophalen', () => {
	it('weigert een site buiten de bronnenlijst zonder iets op te halen', async () => {
		const fetchFn = fakeFetch(() => new Response(recipePage));
		const response = await aiRecipe(post({ url: 'https://evil.com/recept', sources }), env, fetchFn);
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: 'source_not_allowed' });
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it('leest de receptgegevens van de pagina zonder taalmodel', async () => {
		const fetchFn = fakeFetch(() => new Response(recipePage));
		const response = await aiRecipe(post({ url: 'https://www.ah.nl/recept/1', sources, category: 'hoofdgerecht' }), env, fetchFn);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			method: 'structured',
			recipe: {
				title: 'Courgettepasta',
				category: 'hoofdgerecht',
				ingredients: ['300 g pasta', '1 courgette'],
				instructions: 'Kook.\nBak.',
				servings: 4,
				cookTime: 25,
				sourceUrl: 'https://www.ah.nl/recept/1'
			}
		});
		expect(fetchFn).toHaveBeenCalledTimes(1);
	});

	it('volgt een doorverwijzing binnen de bronnenlijst, maar niet daarbuiten', async () => {
		const fetchFn = fakeFetch((url) =>
			url === 'https://ah.nl/r'
				? new Response(null, { status: 301, headers: { Location: 'https://www.ah.nl/r/' } })
				: new Response(recipePage)
		);
		expect((await aiRecipe(post({ url: 'https://ah.nl/r', sources }), env, fetchFn)).status).toBe(200);

		const away = fakeFetch(() => new Response(null, { status: 302, headers: { Location: 'https://evil.com/' } }));
		const response = await aiRecipe(post({ url: 'https://ah.nl/r', sources }), env, away);
		expect(response.status).toBe(422);
		expect(away).toHaveBeenCalledTimes(1);
	});

	it('zonder receptgegevens: het taalmodel zet de paginatekst om', async () => {
		const longText = '<p>Courgettepasta. Ingrediënten: 300 g pasta, 1 courgette. Bereiding: kook en bak.</p>'.repeat(5);
		const fetchFn = fakeFetch((url) => {
			if (url.startsWith('https://api.greenpt.ai')) {
				return jsonResponse({
					choices: [
						{
							message: {
								content:
									'Hier is het recept:\n```json\n{"title":"Courgettepasta","category":"hoofdgerecht","ingredients":["300 g pasta","1 courgette"],"steps":["Kook.","Bak."],"servings":2,"cookTimeMinutes":null}\n```'
							}
						}
					]
				});
			}
			return new Response(`<html><body>${longText}</body></html>`);
		});
		const response = await aiRecipe(post({ url: 'https://ah.nl/r', sources }), env, fetchFn);
		expect(response.status).toBe(200);
		const body = (await response.json()) as { method: string; recipe: Record<string, unknown> };
		expect(body.method).toBe('ai');
		expect(body.recipe).toEqual({
			title: 'Courgettepasta',
			category: 'hoofdgerecht',
			ingredients: ['300 g pasta', '1 courgette'],
			instructions: 'Kook.\nBak.',
			servings: 2,
			sourceUrl: 'https://ah.nl/r'
		});
		const chatCall = fetchFn.mock.calls.find(([u]) => String(u).endsWith('/chat/completions'));
		expect(JSON.parse(String(chatCall?.[1]?.body)).model).toBe('glm-5.3');
	});

	it('pagina niet op te halen: gebruikt de meegestuurde tekst van het zoekresultaat', async () => {
		const fetchFn = fakeFetch((url) =>
			url.startsWith('https://api.greenpt.ai')
				? jsonResponse({ choices: [{ message: { content: '{"title":"Soep","ingredients":["water"],"steps":[]}' } }] })
				: new Response('geblokkeerd', { status: 403 })
		);
		const response = await aiRecipe(post({ url: 'https://ah.nl/r', sources, content: 'Soep: water koken.', category: 'soep' }), env, fetchFn);
		expect(response.status).toBe(200);
		expect(((await response.json()) as { recipe: { category: string } }).recipe.category).toBe('soep');
	});

	it('ongeldig antwoord van het taalmodel of geen tekst: 422', async () => {
		const fetchFn = fakeFetch((url) =>
			url.startsWith('https://api.greenpt.ai')
				? jsonResponse({ choices: [{ message: { content: 'Sorry, geen recept {kapot' } }] })
				: new Response('geblokkeerd', { status: 403 })
		);
		expect((await aiRecipe(post({ url: 'https://ah.nl/r', sources, content: 'iets' }), env, fetchFn)).status).toBe(422);
		const blocked = await aiRecipe(post({ url: 'https://ah.nl/r', sources }), env, fetchFn);
		expect(blocked.status).toBe(422);
		expect(await blocked.json()).toEqual({ error: 'page_unavailable' });
	});

	it('zonder sleutel: niet beschikbaar', async () => {
		expect((await aiRecipe(post({ url: 'https://ah.nl/r', sources }), noKey)).status).toBe(503);
	});
});

describe('parseJsonObject', () => {
	it('vindt JSON tussen tekst en geeft null bij onzin', () => {
		expect(parseJsonObject('bla {"a":1} bla')).toEqual({ a: 1 });
		expect(parseJsonObject('[1,2]')).toBeNull();
		expect(parseJsonObject('{kapot}')).toBeNull();
	});
});
