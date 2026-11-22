// Aanroepen naar GreenPT (OpenAI-compatibel, EU). Zie https://docs.greenpt.ai/
import { CATEGORIES, type RecipeCategory } from '../../src/lib/db/types';
import type { RecipeDraft } from '../../src/lib/api/types';
import { mapCategory } from './jsonld';

export const GREENPT_BASE = 'https://api.greenpt.ai/v1';
export const GREENPT_MODEL = 'glm-5.3';

export type FetchFn = typeof fetch;

export class GreenptError extends Error {
	constructor(readonly status: number) {
		super(`GreenPT antwoordde met ${status}`);
	}
}

export interface WebResult {
	title: string;
	link: string;
	snippet: string;
	relevant_content?: string;
}

async function call(key: string, path: string, body: unknown, fetchFn: FetchFn): Promise<unknown> {
	const response = await fetchFn(`${GREENPT_BASE}${path}`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(25_000)
	});
	if (!response.ok) throw new GreenptError(response.status);
	return response.json();
}

/** Zoekt op het web via GreenPT. Geeft de resultaten in de volgorde van GreenPT. */
export async function webSearch(key: string, query: string, fetchFn: FetchFn): Promise<WebResult[]> {
	const data = (await call(key, '/tools/websearch', { query, count: 10, language: 'nl' }, fetchFn)) as {
		results?: unknown;
	};
	if (!Array.isArray(data?.results)) return [];
	return data.results.filter(
		(r): r is WebResult => typeof r?.link === 'string' && typeof r?.title === 'string'
	).map((r) => ({ ...r, snippet: typeof r.snippet === 'string' ? r.snippet : '' }));
}

const CATEGORY_LIST = CATEGORIES.map((c) => c.value).join(', ');

const PROMPT = `Je krijgt de tekst van een receptpagina. Neem het recept LETTERLIJK over; verzin niets,
vertaal niets en vul niets aan. Antwoord met alleen JSON in deze vorm:
{"title": string, "category": een van [${CATEGORY_LIST}], "ingredients": string[],
 "steps": string[], "servings": number|null, "cookTimeMinutes": number|null}
Staat er geen recept in de tekst, of is het een overzicht van meerdere recepten, antwoord dan met {"title": null}.`;

/** Haalt het eerste {...}-blok uit een antwoord en leest het als JSON. */
export function parseJsonObject(text: string): Record<string, unknown> | null {
	const start = text.indexOf('{');
	const end = text.lastIndexOf('}');
	if (start < 0 || end <= start) return null;
	try {
		const value = JSON.parse(text.slice(start, end + 1));
		return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null;
	} catch {
		return null;
	}
}

const strings = (v: unknown) =>
	Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean) : [];
const positive = (v: unknown) =>
	typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 10_000 ? Math.round(v) : undefined;

/** Laat het taalmodel het recept uit paginatekst halen. Null als er geen recept in staat. */
export async function chatExtract(
	key: string,
	text: string,
	url: string,
	fallbackCategory: RecipeCategory | undefined,
	fetchFn: FetchFn
): Promise<RecipeDraft | null> {
	const data = (await call(
		key,
		'/chat/completions',
		{
			model: GREENPT_MODEL,
			temperature: 0,
			messages: [
				{ role: 'system', content: PROMPT },
				{ role: 'user', content: `Pagina: ${url}\n\n${text}` }
			]
		},
		fetchFn
	)) as { choices?: { message?: { content?: unknown } }[] };
	const content = data?.choices?.[0]?.message?.content;
	if (typeof content !== 'string') return null;
	const parsed = parseJsonObject(content);
	if (!parsed || typeof parsed.title !== 'string' || !parsed.title.trim()) return null;
	const ingredients = strings(parsed.ingredients);
	if (ingredients.length === 0) return null;

	const recipe: RecipeDraft = {
		title: parsed.title.trim(),
		category: mapCategory(typeof parsed.category === 'string' ? [parsed.category] : [], fallbackCategory),
		ingredients,
		instructions: strings(parsed.steps).join('\n'),
		sourceUrl: url
	};
	const servings = positive(parsed.servings);
	const cookTime = positive(parsed.cookTimeMinutes);
	if (servings) recipe.servings = servings;
	if (cookTime) recipe.cookTime = cookTime;
	return recipe;
}
