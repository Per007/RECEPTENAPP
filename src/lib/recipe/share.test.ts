import { describe, it, expect } from 'vitest';
import { buildShareUrl, readSharedRecipe, type SharedRecipe } from './share';

const bolognese: SharedRecipe = {
	title: 'Spaghetti bolognese',
	category: 'hoofdgerecht',
	ingredients: ['300 g spaghetti', '0,5 courgette', '2 tl "gedroogde" oregano', '50% minder zout'],
	instructions: 'Bak het gehakt rul.\nVoeg de passata toe & laat 20 min. pruttelen.',
	servings: 4,
	cookTime: 30,
	notes: 'Lekker met crème fraîche 🍝'
};

describe('deellink', () => {
	it('bevat alleen tekens die WhatsApp niet afkapt of omzet', async () => {
		const url = await buildShareUrl('https://example.org/recepten/shared', bolognese);
		expect(url).toMatch(/^https:\/\/example\.org\/recepten\/shared\?r=[A-Za-z0-9_-]+$/);
	});

	it('levert na het openen hetzelfde recept op', async () => {
		const url = new URL(await buildShareUrl('https://example.org/recepten/shared', bolognese));
		expect(await readSharedRecipe(url.searchParams)).toEqual(bolognese);
	});

	it('is korter dan de oude JSON-link', async () => {
		const long = { ...bolognese, instructions: 'Roer goed door en laat sudderen. '.repeat(30) };
		const url = await buildShareUrl('https://example.org/s', long);
		expect(url.length).toBeLessThan(encodeURIComponent(JSON.stringify(long)).length / 2);
	});

	it('kan oude links (?data=JSON) nog openen', async () => {
		const params = new URLSearchParams({ data: JSON.stringify(bolognese) });
		expect(await readSharedRecipe(params)).toEqual(bolognese);
	});

	it('geeft null bij een kapotte of onvolledige link', async () => {
		expect(await readSharedRecipe(new URLSearchParams('r=kapot!!'))).toBeNull();
		expect(await readSharedRecipe(new URLSearchParams('data={"title"'))).toBeNull();
		expect(await readSharedRecipe(new URLSearchParams({ data: '{"title":"x"}' }))).toBeNull();
		expect(await readSharedRecipe(new URLSearchParams())).toBeNull();
	});
});
