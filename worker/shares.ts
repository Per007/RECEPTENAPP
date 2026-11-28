import { MAX_RECIPE_BYTES } from '../src/lib/api/types';
import { fail, json } from './http';
import type { Env } from './index';
import { parseFields } from './recipes';

/** Lengte van de deelcode: 10 base64url-tekens = 60 bits van de SHA-256. */
const SHARE_ID_LENGTH = 10;

function toBase64Url(bytes: Uint8Array): string {
	return btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
}

/** Bewaart een recept om te delen en geeft een korte code terug. */
export async function createShare(request: Request, env: Env): Promise<Response> {
	const text = await request.text();
	if (text.length > MAX_RECIPE_BYTES) return fail(400, 'invalid_recipe');

	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		return fail(400, 'invalid_recipe');
	}
	if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail(400, 'invalid_recipe');

	// Dezelfde controle als bij opslaan, maar zonder foto's en favoriet.
	const parsed = parseFields({ ...body, photoIds: [], createdAt: undefined });
	if (!parsed) return fail(400, 'invalid_recipe');
	const { photoIds: _photos, isFavorite: _favorite, ...recipe } = parsed.fields;

	const data = JSON.stringify(recipe);
	const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)));
	const id = toBase64Url(hash).slice(0, SHARE_ID_LENGTH);

	await env.DB.prepare('INSERT OR IGNORE INTO shares (id, data, created_at) VALUES (?, ?, ?)')
		.bind(id, data, new Date().toISOString())
		.run();
	return json({ id });
}

/** Haalt een gedeeld recept op. Vraagt geen code: de ontvanger heeft misschien geen receptenboek. */
export async function getShare(env: Env, id: string): Promise<Response> {
	const row = await env.DB.prepare('SELECT data FROM shares WHERE id = ?').bind(id).first<{ data: string }>();
	if (!row) return fail(404, 'not_found');
	return json({ recipe: JSON.parse(row.data) });
}
