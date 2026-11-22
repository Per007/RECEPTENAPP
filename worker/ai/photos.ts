// /api/ai/photos: foto's van een gerecht zoeken op de bronnenlijst.
// /api/ai/photo: één gevonden foto ophalen (de app kan die niet zelf van een andere site lezen).
import type { AiPhotosRequest, PhotoCandidate } from '../../src/lib/api/types';
import { fail, json } from '../http';
import type { Env } from '../index';
import { webSearch, type FetchFn } from './greenpt';
import { aiError, fetchPage, readBody, readLimited, text } from './handlers';
import { extractImage } from './jsonld';
import { hostAllowed, parseSources } from './sources';

const MAX_PHOTOS = 6;
/** Per bron zoveel pagina's bekijken. */
const PAGES_PER_SOURCE = 2;
const MAX_IMAGE_BYTES = 5_000_000;
const IMAGE_TYPES = /^image\/(jpeg|png|webp|gif|avif)\b/i;

const encoder = new TextEncoder();

function base64url(bytes: ArrayBuffer): string {
	let binary = '';
	for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmacKey(secret: string): Promise<CryptoKey> {
	return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

/** Ondertekent een foto-url, zodat /api/ai/photo alleen foto's ophaalt die de server zelf vond. */
export async function signImage(secret: string, url: string): Promise<string> {
	const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(`photo:${url}`));
	return base64url(signature);
}

export async function verifyImage(secret: string, url: string, token: string): Promise<boolean> {
	const expected = await signImage(secret, url);
	if (expected.length !== token.length) return false;
	let diff = 0;
	for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
	return diff === 0;
}

/** De foto op een opgehaalde pagina als ondertekende kandidaat, of null. */
export async function photoFromPage(
	html: string,
	pageUrl: string,
	source: string,
	secret: string
): Promise<PhotoCandidate | null> {
	const imageUrl = extractImage(html, pageUrl);
	if (!imageUrl) return null;
	return { imageUrl, token: await signImage(secret, imageUrl), pageUrl, source };
}

/** De https-bronpagina van het recept met zijn eigen site als bron, of null. */
function ownPage(value: unknown): { url: string; source: string } | null {
	if (typeof value !== 'string') return null;
	try {
		const url = new URL(value);
		if (url.protocol !== 'https:') return null;
		return { url: url.toString(), source: url.hostname.toLowerCase().replace(/^www\./, '') };
	} catch {
		return null;
	}
}

export async function aiPhotos(request: Request, env: Env, fetchFn: FetchFn = fetch): Promise<Response> {
	const key = env.GREENPT_API_KEY;
	if (!key) return fail(503, 'ai_unavailable');
	const body = (await readBody(request)) as Partial<Record<keyof AiPhotosRequest, unknown>> | null;
	const sources = parseSources(body?.sources);
	const title = text(body?.title);
	if (!sources || !title) return fail(400, 'invalid_request');

	// De bronpagina van het recept zelf eerst: daar staat precies dit gerecht.
	const pages: { url: string; source: string }[] = [];
	const own = ownPage(body?.sourceUrl);
	if (own) pages.push(own);

	const settled = await Promise.allSettled(
		sources.map((source) => webSearch(key, `${title} recept ${source}`, fetchFn))
	);
	if (!own && settled.every((s) => s.status === 'rejected')) {
		return aiError((settled[0] as PromiseRejectedResult).reason);
	}
	const seen = new Set(pages.map((p) => p.url));
	for (const [index, s] of settled.entries()) {
		let taken = 0;
		for (const hit of s.status === 'fulfilled' ? s.value : []) {
			const url = hit.link.split('#')[0];
			if (taken >= PAGES_PER_SOURCE || seen.has(url) || !hostAllowed(url, [sources[index]])) continue;
			seen.add(url);
			pages.push({ url, source: sources[index] });
			taken++;
		}
	}

	const found = await Promise.all(
		pages.map(async ({ url, source }) => {
			const html = await fetchPage(url, [source], fetchFn);
			return html ? photoFromPage(html, url, source, key) : null;
		})
	);
	const photos: PhotoCandidate[] = [];
	const images = new Set<string>();
	for (const photo of found) {
		if (!photo || images.has(photo.imageUrl) || photos.length >= MAX_PHOTOS) continue;
		images.add(photo.imageUrl);
		photos.push(photo);
	}
	return json({ photos });
}

export async function aiPhoto(request: Request, env: Env, fetchFn: FetchFn = fetch): Promise<Response> {
	const key = env.GREENPT_API_KEY;
	if (!key) return fail(503, 'ai_unavailable');
	const body = await readBody(request);
	const url = body?.url;
	const token = body?.token;
	if (typeof url !== 'string' || typeof token !== 'string' || !url.startsWith('https://')) {
		return fail(400, 'invalid_request');
	}
	if (!(await verifyImage(key, url, token))) return fail(400, 'invalid_request');

	try {
		const response = await fetchFn(url, {
			headers: { Accept: 'image/*', 'User-Agent': 'Mozilla/5.0 (compatible; MijnRecepten/1.0)' },
			signal: AbortSignal.timeout(10_000)
		});
		const type = response.headers.get('Content-Type') ?? '';
		if (!response.ok || !IMAGE_TYPES.test(type)) return fail(422, 'photo_unavailable');
		const bytes = await readLimited(response, MAX_IMAGE_BYTES, false);
		if (!bytes) return fail(422, 'photo_unavailable');
		return new Response(bytes, { headers: { 'Content-Type': type.split(';')[0], 'Cache-Control': 'private, no-store' } });
	} catch {
		return fail(422, 'photo_unavailable');
	}
}
