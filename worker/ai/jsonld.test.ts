import { describe, it, expect } from 'vitest';
import { cleanText, extractRecipe, mapCategory, pageText, parseIsoDuration, parseYield } from './jsonld';

const page = (data: unknown) =>
	`<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body>x</body></html>`;

describe('parseIsoDuration', () => {
	it('zet ISO-8601 om naar minuten', () => {
		expect(parseIsoDuration('PT1H30M')).toBe(90);
		expect(parseIsoDuration('PT45M')).toBe(45);
		expect(parseIsoDuration('P0DT2H')).toBe(120);
	});
	it('geeft undefined bij onzin of nul', () => {
		expect(parseIsoDuration('bla')).toBeUndefined();
		expect(parseIsoDuration('PT0M')).toBeUndefined();
		expect(parseIsoDuration(undefined)).toBeUndefined();
	});
});

describe('parseYield', () => {
	it('pakt het eerste getal', () => {
		expect(parseYield('4 personen')).toBe(4);
		expect(parseYield(['6', '6 stuks'])).toBe(6);
		expect(parseYield(2)).toBe(2);
		expect(parseYield('een paar')).toBeUndefined();
	});
});

describe('mapCategory', () => {
	it('herkent Nederlandse en Engelse woorden', () => {
		expect(mapCategory(['Dessert'])).toBe('dessert');
		expect(mapCategory(['soepen'])).toBe('soep');
		expect(mapCategory(['Main course'])).toBe('hoofdgerecht');
	});
	it('valt terug op de gekozen categorie, anders hoofdgerecht', () => {
		expect(mapCategory([], 'salade')).toBe('salade');
		expect(mapCategory(['iets vreemds'])).toBe('hoofdgerecht');
	});
});

describe('cleanText', () => {
	it('haalt tags en entiteiten weg', () => {
		expect(cleanText('Bak &amp; roer <b>goed</b>&nbsp;door&#39;s')).toBe("Bak & roer goed door's");
	});
});

describe('extractRecipe', () => {
	const url = 'https://www.ah.nl/allerhande/recept/1';

	it('leest een los Recipe-object', () => {
		const recipe = extractRecipe(
			page({
				'@context': 'https://schema.org',
				'@type': 'Recipe',
				name: 'Pasta &amp; courgette',
				recipeIngredient: ['300 g pasta', '1 <i>courgette</i>'],
				recipeInstructions: 'Kook de pasta. Bak de courgette.',
				recipeYield: '4 personen',
				totalTime: 'PT30M',
				recipeCategory: 'Hoofdgerecht'
			}),
			url
		);
		expect(recipe).toEqual({
			title: 'Pasta & courgette',
			category: 'hoofdgerecht',
			ingredients: ['300 g pasta', '1 courgette'],
			instructions: 'Kook de pasta. Bak de courgette.',
			servings: 4,
			cookTime: 30,
			sourceUrl: url
		});
	});

	it('vindt het recept in @graph met @type als lijst, en stappen in secties', () => {
		const recipe = extractRecipe(
			page({
				'@graph': [
					{ '@type': 'WebPage', name: 'pagina' },
					{
						'@type': ['Recipe', 'Thing'],
						name: 'Tiramisu',
						recipeIngredient: ['mascarpone'],
						recipeInstructions: [
							{
								'@type': 'HowToSection',
								name: 'Crème',
								itemListElement: [
									{ '@type': 'HowToStep', text: 'Klop de eieren.' },
									{ '@type': 'HowToStep', text: 'Spatel de mascarpone erdoor.' }
								]
							},
							{ '@type': 'HowToStep', text: 'Zet koud.' }
						],
						prepTime: 'PT20M',
						cookTime: 'PT10M',
						keywords: 'dessert, italiaans'
					}
				]
			}),
			url,
			'hoofdgerecht'
		);
		expect(recipe?.title).toBe('Tiramisu');
		expect(recipe?.instructions).toBe('Klop de eieren.\nSpatel de mascarpone erdoor.\nZet koud.');
		expect(recipe?.cookTime).toBe(30);
		expect(recipe?.category).toBe('dessert');
	});

	it('slaat kapotte blokken over en vindt een recept in een lijst', () => {
		const html =
			'<script type="application/ld+json">{kapot</script>' +
			`<script type='application/ld+json'>${JSON.stringify([
				{ '@type': 'Organization' },
				{ '@type': 'Recipe', name: 'Soep', recipeIngredient: ['water'], recipeInstructions: ['Koken.'] }
			])}</script>`;
		const recipe = extractRecipe(html, url, 'soep');
		expect(recipe?.title).toBe('Soep');
		expect(recipe?.category).toBe('soep');
		expect(recipe?.servings).toBeUndefined();
	});

	it("slaat overzichtspagina's over die zich als recept voordoen", () => {
		const overview = (name: string) =>
			extractRecipe(page({ '@type': 'Recipe', name, recipeIngredient: ['ui'], recipeInstructions: 'Bak.' }), url);
		expect(overview('Recepten in 60+ minuten')).toBeNull();
		expect(overview('15 x pasta')).toBeNull();
		expect(overview('Pasta met 3 x kaas')?.title).toBe('Pasta met 3 x kaas');
	});

	it('geeft null zonder recept of zonder ingrediënten', () => {
		expect(extractRecipe('<html>niets</html>', url)).toBeNull();
		expect(extractRecipe(page({ '@type': 'Recipe', name: 'Leeg' }), url)).toBeNull();
	});
});

describe('pageText', () => {
	it('haalt scripts, styles en tags weg en kort in', () => {
		const text = pageText('<style>a{}</style><script>x()</script><h1>Titel</h1><p>Tekst</p>', 8);
		expect(text).toBe('Titel Te');
	});
});
