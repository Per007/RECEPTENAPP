import { describe, it, expect } from 'vitest';
import { api, db, newBook } from './test-helpers';

const bolognese = {
	title: 'Spaghetti bolognese',
	category: 'hoofdgerecht',
	ingredients: ['300 g spaghetti', '300 g gehakt'],
	instructions: 'Bak het gehakt rul.\nVoeg de passata toe.',
	servings: 4,
	cookTime: 30,
	notes: 'Lekker met "Parmezaanse" kaas 🍝',
	sourceUrl: 'https://example.org/bolognese',
	origin: 'ai'
};

function share(code: string | undefined, body: unknown) {
	return api('/api/shares', {
		method: 'POST',
		code,
		headers: { 'Content-Type': 'application/json' },
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});
}

describe('gedeelde recepten', () => {
	it('geeft een korte code terug waarmee iedereen het recept kan ophalen', async () => {
		const code = await newBook();
		const created = await share(code, bolognese);
		expect(created.status).toBe(200);
		const { id } = (await created.json()) as { id: string };
		expect(id).toMatch(/^[A-Za-z0-9_-]{10}$/);

		// Zonder receptenboek-code: de ontvanger heeft misschien geen boek.
		const fetched = await api(`/api/shares/${id}`);
		expect(fetched.status).toBe(200);
		expect(await fetched.json()).toEqual({ recipe: bolognese });
	});

	it('geeft voor hetzelfde recept dezelfde code en bewaart het één keer', async () => {
		const code = await newBook();
		const a = (await (await share(code, bolognese)).json()) as { id: string };
		const b = (await (await share(code, { ...bolognese })).json()) as { id: string };
		expect(a.id).toBe(b.id);
		const row = await db.prepare('SELECT COUNT(*) AS n FROM shares WHERE id = ?').bind(a.id).first<{ n: number }>();
		expect(row?.n).toBe(1);
	});

	it('houdt alleen recept-velden over (geen foto’s of favoriet)', async () => {
		const code = await newBook();
		const { id } = (await (
			await share(code, { ...bolognese, photoIds: ['p1'], isFavorite: true, geheim: 'x' })
		).json()) as { id: string };
		const { recipe } = (await (await api(`/api/shares/${id}`)).json()) as { recipe: object };
		expect(recipe).toEqual(bolognese);
	});

	it('weigert zonder geldige receptenboek-code', async () => {
		expect((await share(undefined, bolognese)).status).toBe(401);
	});

	it('weigert een ongeldig of te groot recept', async () => {
		const code = await newBook();
		expect((await share(code, '{kapot')).status).toBe(400);
		expect((await share(code, { title: '', category: 'soep' })).status).toBe(400);
		expect((await share(code, { title: 'x', category: 'pizza' })).status).toBe(400);
		expect((await share(code, { ...bolognese, notes: 'a'.repeat(200_001) })).status).toBe(400);
	});

	it('geeft 404 bij een onbekende code', async () => {
		expect((await api('/api/shares/bestaatniet')).status).toBe(404);
	});
});
