import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildShareUrl, createShareUrl, readSharedRecipe, type SharedRecipe } from './share';
import { createShare, getShare, OfflineError } from '$lib/api/client';

vi.mock('$lib/api/client', async (importOriginal) => {
	const original = await importOriginal<typeof import('$lib/api/client')>();
	return { ...original, createShare: vi.fn(), getShare: vi.fn() };
});

beforeEach(() => {
	vi.mocked(createShare).mockReset();
	vi.mocked(getShare).mockReset();
});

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

describe('korte deellink', () => {
	it('gebruikt de korte code van de server', async () => {
		vi.mocked(createShare).mockResolvedValue('Xk3fP9aQ2m');
		expect(await createShareUrl('https://example.org/recepten/shared', bolognese)).toBe(
			'https://example.org/recepten/shared?s=Xk3fP9aQ2m'
		);
		expect(createShare).toHaveBeenCalledWith(bolognese);
	});

	it('valt terug op de lange link als de server niet lukt (bijv. offline)', async () => {
		vi.mocked(createShare).mockRejectedValue(new OfflineError());
		const url = await createShareUrl('https://example.org/recepten/shared', bolognese);
		expect(url).toMatch(/\?r=[A-Za-z0-9_-]+$/);
		expect(await readSharedRecipe(new URL(url).searchParams)).toEqual(bolognese);
	});

	it('opent een korte link via de server', async () => {
		vi.mocked(getShare).mockResolvedValue(bolognese);
		expect(await readSharedRecipe(new URLSearchParams('s=Xk3fP9aQ2m'))).toEqual(bolognese);
		expect(getShare).toHaveBeenCalledWith('Xk3fP9aQ2m');
	});

	it('geeft null bij een onbekende korte code, en meldt geen verbinding apart', async () => {
		vi.mocked(getShare).mockResolvedValue(null);
		expect(await readSharedRecipe(new URLSearchParams('s=bestaatniet'))).toBeNull();
		expect(await readSharedRecipe(new URLSearchParams('s=ongeldig!'))).toBeNull();

		vi.mocked(getShare).mockRejectedValue(new OfflineError());
		await expect(readSharedRecipe(new URLSearchParams('s=Xk3fP9aQ2m'))).rejects.toBeInstanceOf(OfflineError);
	});
});
