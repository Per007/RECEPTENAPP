// /api/ai/*: recepten zoeken op de bronnenlijst en één gevonden recept ophalen.
import { CATEGORIES, getCategoryLabel, type RecipeCategory } from '../../src/lib/db/types';
import type { AiCriteria, AiRecipeResponse, AiSearchResult } from '../../src/lib/api/types';
import { fail, json } from '../http';
import type { Env } from '../index';
import { chatExtract, GreenptError, webSearch, type FetchFn, type WebResult } from './greenpt';
import { extractRecipe, pageText } from './jsonld';
import { photoFromPage } from './photos';
import { hostAllowed, parseSources } from './sources';

const MAX_RESULTS = 10;
/** Per bron hooguit zoveel resultaten, zodat één site de lijst niet vult. */
const MAX_PER_SOURCE = 4;
const MAX_PAGE_BYTES = 2_000_000;
const MAX_CONTENT_CHARS = 8_000;
const MAX_TEXT = 300;
const CATEGORY_VALUES = new Set<string>(CATEGORIES.map((c) => c.value));

export function aiStatus(env: Env): Response {
	return json({ available: Boolean(env.GREENPT_API_KEY) });
}

export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
	try {
		const body = await request.json();
		return typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

export const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, MAX_TEXT) : '');
const count = (v: unknown, max: number) =>
	typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= max ? v : undefined;
const category = (v: unknown) =>
	typeof v === 'string' && CATEGORY_VALUES.has(v) ? (v as RecipeCategory) : undefined;

/** Controleert de voorwaarden; null als er geen enkele bruikbare voorwaarde is. */
export function parseCriteria(value: unknown): AiCriteria | null {
	if (typeof value !== 'object' || value === null) return null;
	const v = value as Record<string, unknown>;
	const criteria: AiCriteria = {};
	if (text(v.ingredients)) criteria.ingredients = text(v.ingredients);
	if (text(v.wishes)) criteria.wishes = text(v.wishes);
	if (category(v.category)) criteria.category = category(v.category);
	if (count(v.maxCookTime, 1440)) criteria.maxCookTime = count(v.maxCookTime, 1440);
	if (count(v.servings, 100)) criteria.servings = count(v.servings, 100);
	return Object.keys(criteria).length > 0 ? criteria : null;
}

/** De zoekvraag voor één bron. */
export function buildQuery(criteria: AiCriteria, source: string): string {
	const parts: string[] = [];
	if (criteria.category && criteria.category !== 'anders') parts.push(getCategoryLabel(criteria.category).toLowerCase());
	if (criteria.ingredients) parts.push(criteria.ingredients);
	if (criteria.wishes) parts.push(criteria.wishes);
	if (criteria.maxCookTime) parts.push(`max ${criteria.maxCookTime} minuten`);
	if (criteria.servings) parts.push(`${criteria.servings} personen`);
	// GreenPT negeert "site:", dus de sitenaam gaat als gewoon zoekwoord mee; daarna filteren we op host.
	parts.push('recept', source);
	return parts.join(' ');
}

export function aiError(error: unknown): Response {
	if (error instanceof GreenptError && error.status === 429) return fail(429, 'rate_limited');
	console.error(error);
	return fail(502, 'ai_failed');
}

export async function aiSearch(request: Request, env: Env, fetchFn: FetchFn = fetch): Promise<Response> {
	const key = env.GREENPT_API_KEY;
	if (!key) return fail(503, 'ai_unavailable');
	const body = await readBody(request);
	const sources = parseSources(body?.sources);
	const criteria = parseCriteria(body?.criteria);
	if (!sources || !criteria) return fail(400, 'invalid_request');

	const settled = await Promise.allSettled(
		sources.map((source) => webSearch(key, buildQuery(criteria, source), fetchFn))
	);
	if (settled.every((s) => s.status === 'rejected')) {
		return aiError((settled[0] as PromiseRejectedResult).reason);
	}

	// Om en om per bron, zodat één site de lijst niet vult.
	// Alleen resultaten van de eigen bron (zoeken op de naam geeft ook andere sites), zonder dubbelen.
	const seen = new Set<string>();
	const perSource = settled.map((s, index) => {
		const kept: { hit: WebResult; url: string }[] = [];
		for (const hit of s.status === 'fulfilled' ? s.value : []) {
			const url = hit.link.split('#')[0];
			if (hostAllowed(url, [sources[index]]) && !seen.has(url) && kept.length < MAX_PER_SOURCE) {
				seen.add(url);
				kept.push({ hit, url });
			}
		}
		return kept;
	});
	const results: AiSearchResult[] = [];
	for (let i = 0; results.length < MAX_RESULTS && perSource.some((list) => i < list.length); i++) {
		for (const [index, list] of perSource.entries()) {
			const item = list[i];
			if (!item || results.length >= MAX_RESULTS) continue;
			const { hit, url } = item;
			const result: AiSearchResult = { title: hit.title.trim(), url, snippet: hit.snippet.trim(), source: sources[index] };
			if (hit.relevant_content) result.content = hit.relevant_content.slice(0, MAX_CONTENT_CHARS);
			results.push(result);
		}
	}
	return json({ results });
}

/**
 * Leest een antwoord tot hooguit max bytes. Is het groter, dan geeft het het begin (truncate)
 * of null.
 */
export async function readLimited(response: Response, max: number, truncate: boolean): Promise<Uint8Array | null> {
	if (!response.body) return null;
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > max) {
			await reader.cancel();
			if (!truncate) return null;
			break;
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

/**
 * Haalt een pagina op met een tijds- en groottegrens. Doorverwijzingen volgen we zelf,
 * en alleen naar sites op de bronnenlijst. Null als het niet lukt.
 */
export async function fetchPage(url: string, sources: string[], fetchFn: FetchFn): Promise<string | null> {
	try {
		const signal = AbortSignal.timeout(8_000);
		let current = url;
		let response: Response | null = null;
		for (let hop = 0; hop < 4; hop++) {
			response = await fetchFn(current, {
				headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (compatible; MijnRecepten/1.0)' },
				redirect: 'manual',
				signal
			});
			const location = response.headers.get('Location');
			if (response.status < 300 || response.status >= 400 || !location) break;
			current = new URL(location, current).toString();
			if (!hostAllowed(current, sources)) return null;
			response = null;
		}
		if (!response || !response.ok) return null;
		const bytes = await readLimited(response, MAX_PAGE_BYTES, true);
		if (!bytes) return null;
		return new TextDecoder().decode(bytes);
	} catch {
		return null;
	}
}

export async function aiRecipe(request: Request, env: Env, fetchFn: FetchFn = fetch): Promise<Response> {
	const key = env.GREENPT_API_KEY;
	if (!key) return fail(503, 'ai_unavailable');
	const body = await readBody(request);
	const sources = parseSources(body?.sources);
	if (!sources || typeof body?.url !== 'string') return fail(400, 'invalid_request');
	const url = body.url;
	if (!hostAllowed(url, sources)) return fail(400, 'source_not_allowed');
	const fallbackCategory = category(body.category);

	const html = await fetchPage(url, sources, fetchFn);
	const photo = html ? await photoFromPage(html, url, hostAllowed(url, sources)!, key) : null;
	const withPhoto = (response: AiRecipeResponse) => (photo ? { ...response, photo } : response);
	const structured = html ? extractRecipe(html, url, fallbackCategory) : null;
	if (structured) return json(withPhoto({ recipe: structured, method: 'structured' }));

	const pageContent = html ? pageText(html) : '';
	const given = typeof body.content === 'string' ? body.content.trim().slice(0, MAX_CONTENT_CHARS) : '';
	const content = pageContent.length > 200 ? pageContent : given;
	// Pagina niet op te halen (de site blokkeert ons) en geen tekst van GreenPT: daar is niets aan te doen.
	if (!content) return fail(422, html ? 'no_recipe_found' : 'page_unavailable');
	try {
		const recipe = await chatExtract(key, content, url, fallbackCategory, fetchFn);
		if (!recipe) return fail(422, 'no_recipe_found');
		return json(withPhoto({ recipe, method: 'ai' }));
	} catch (error) {
		return aiError(error);
	}
}
