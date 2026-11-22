import { describe, it, expect, vi } from 'vitest';
import type { Env } from '../index';
import { aiPhoto, aiPhotos, signImage, verifyImage } from './photos';
import { aiRecipe } from './handlers';

const env = { GREENPT_API_KEY: 'test-key' } as unknown as Env;
const noKey = {} as unknown as Env;

const post = (body: unknown) =>
	new Request('https://example.com/api/ai/x', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});

const jsonResponse = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

const pageWithImage = (img: string) =>
	`<script type="application/ld+json">${JSON.stringify({
		'@type': 'Recipe',
		name: 'Courgettepasta',
		image: img,
		recipeIngredient: ['300 g pasta']
	})}</script>`;

function fakeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
	return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init));
}

describe('ondertekenen', () => {
	it('accepteert alleen de handtekening van dezelfde url en sleutel', async () => {
		const token = await signImage('k', 'https://x.nl/a.jpg');
		expect(await verifyImage('k', 'https://x.nl/a.jpg', token)).toBe(true);
		expect(await verifyImage('k', 'https://x.nl/b.jpg', token)).toBe(false);
		expect(await verifyImage('ander', 'https://x.nl/a.jpg', token)).toBe(false);
	});
});

describe('fotos zoeken', () => {
	it('zonder sleutel: niet beschikbaar; zonder titel of bronnen: ongeldig', async () => {
		expect((await aiPhotos(post({ title: 'x', sources: ['jumbo.com'] }), noKey)).status).toBe(503);
		expect((await aiPhotos(post({ title: '', sources: ['jumbo.com'] }), env)).status).toBe(400);
		expect((await aiPhotos(post({ title: 'x', sources: [] }), env)).status).toBe(400);
	});

	it('kijkt eerst op de eigen bronpagina, dan op de bronnen, zonder dubbele fotos', async () => {
		const fetchFn = fakeFetch((url) => {
			if (url.includes('greenpt')) {
				return jsonResponse({
					results: [
						{ title: 'a', link: 'https://www.jumbo.com/recepten/a' },
						{ title: 'b', link: 'https://www.jumbo.com/recepten/b' },
						{ title: 'c', link: 'https://www.jumbo.com/recepten/c' },
						{ title: 'elders', link: 'https://elders.nl/recept' }
					]
				});
			}
			if (url === 'https://mijnblog.nl/pasta') return new Response(pageWithImage('https://mijnblog.nl/p.jpg'));
			if (url.endsWith('/a')) return new Response(pageWithImage('https://static.jumbo.com/a.jpg'));
			if (url.endsWith('/b')) return new Response(pageWithImage('https://static.jumbo.com/a.jpg'));
			return new Response('nee', { status: 404 });
		});
		const response = await aiPhotos(
			post({ title: 'Courgettepasta', sources: ['jumbo.com'], sourceUrl: 'https://mijnblog.nl/pasta' }),
			env,
			fetchFn
		);
		const { photos } = (await response.json()) as { photos: { imageUrl: string; source: string; token: string }[] };
		expect(photos.map((p) => [p.imageUrl, p.source])).toEqual([
			['https://mijnblog.nl/p.jpg', 'mijnblog.nl'],
			['https://static.jumbo.com/a.jpg', 'jumbo.com']
		]);
		expect(await verifyImage('test-key', photos[0].imageUrl, photos[0].token)).toBe(true);
		const fetched = fetchFn.mock.calls.map((c) => String(c[0]));
		expect(fetched).not.toContain('https://elders.nl/recept');
		expect(fetched).not.toContain('https://www.jumbo.com/recepten/c'); // hooguit 2 pagina's per bron
	});

	it('GreenPT-fout en geen eigen pagina: 502', async () => {
		const fetchFn = fakeFetch(() => new Response('', { status: 500 }));
		expect((await aiPhotos(post({ title: 'x', sources: ['jumbo.com'] }), env, fetchFn)).status).toBe(502);
	});
});

describe('foto ophalen', () => {
	it('weigert een url zonder geldige handtekening zonder iets op te halen', async () => {
		const fetchFn = fakeFetch(() => new Response('x'));
		const response = await aiPhoto(post({ url: 'https://x.nl/a.jpg', token: 'vals' }), env, fetchFn);
		expect(response.status).toBe(400);
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it('geeft de afbeelding door met het juiste type', async () => {
		const url = 'https://x.nl/a.jpg';
		const fetchFn = fakeFetch(
			() => new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/jpeg; q=1' } })
		);
		const response = await aiPhoto(post({ url, token: await signImage('test-key', url) }), env, fetchFn);
		expect(response.status).toBe(200);
		expect(response.headers.get('Content-Type')).toBe('image/jpeg');
		expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([1, 2, 3]);
	});

	it('geen afbeelding (bijv. svg): 422', async () => {
		const url = 'https://x.nl/a.svg';
		const fetchFn = fakeFetch(() => new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } }));
		const response = await aiPhoto(post({ url, token: await signImage('test-key', url) }), env, fetchFn);
		expect(response.status).toBe(422);
	});
});

describe('recept ophalen met foto', () => {
	it('geeft de foto van de receptpagina mee', async () => {
		const fetchFn = fakeFetch(() => new Response(pageWithImage('https://static.jumbo.com/a.jpg')));
		const response = await aiRecipe(
			post({ url: 'https://www.jumbo.com/recepten/a', sources: ['jumbo.com'] }),
			env,
			fetchFn
		);
		const body = (await response.json()) as { photo?: { imageUrl: string; source: string } };
		expect(body.photo).toMatchObject({ imageUrl: 'https://static.jumbo.com/a.jpg', source: 'jumbo.com' });
	});
});
