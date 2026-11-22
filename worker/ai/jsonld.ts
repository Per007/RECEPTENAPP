// Leest de receptgegevens die receptsites voor zoekmachines in hun pagina zetten
// (schema.org Recipe in JSON-LD), zodat we ingrediënten en stappen letterlijk overnemen.
import { CATEGORIES, type RecipeCategory } from '../../src/lib/db/types';
import type { RecipeDraft } from '../../src/lib/api/types';

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	deg: '°',
	frac12: '½',
	frac14: '¼',
	frac34: '¾'
};

function decodeEntities(s: string): string {
	return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (match, code: string) => {
		if (code[0] === '#') {
			const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
			return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : match;
		}
		return ENTITIES[code.toLowerCase()] ?? match;
	});
}

/** Tekst zonder HTML-tags en -entiteiten, met enkele spaties. */
export function cleanText(s: string): string {
	return decodeEntities(s.replace(/<[^>]*>/g, ' '))
		.replace(/\s+/g, ' ')
		.trim();
}

/** De zichtbare tekst van een pagina, ingekort, voor de terugvaloptie met het taalmodel. */
export function pageText(html: string, max = 20000): string {
	const stripped = html
		.replace(/<(script|style|noscript|svg|head)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<(br|p|li|h[1-6]|div|tr)[^>]*>/gi, '\n');
	return cleanText(stripped).slice(0, max);
}

/** ISO-8601-duur ("PT1H30M") naar minuten. */
export function parseIsoDuration(value: unknown): number | undefined {
	if (typeof value !== 'string') return undefined;
	const m = value.trim().match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
	if (!m) return undefined;
	const minutes = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) + Math.round(Number(m[4] ?? 0) / 60);
	return minutes > 0 ? minutes : undefined;
}

/** "4 personen", ["6", "6 stuks"] of 2 → het eerste getal. */
export function parseYield(value: unknown): number | undefined {
	const first = Array.isArray(value) ? value[0] : value;
	if (typeof first === 'number') return first > 0 ? Math.round(first) : undefined;
	if (typeof first !== 'string') return undefined;
	const m = first.match(/\d+/);
	const n = m ? Number(m[0]) : 0;
	return n > 0 && n < 1000 ? n : undefined;
}

const CATEGORY_WORDS: [RegExp, RecipeCategory][] = [
	[/voorgerecht|starter|appetizer|amuse/, 'voorgerecht'],
	[/bijgerecht|side dish/, 'bijgerecht'],
	[/dessert|nagerecht|toetje|taart|gebak|cake|koek/, 'dessert'],
	[/soep|soup/, 'soep'],
	[/salade|salad/, 'salade'],
	[/ontbijt|breakfast|brunch/, 'ontbijt'],
	[/drank|drink|cocktail|smoothie|beverage/, 'drank'],
	[/snack|borrel|hapje|lunch/, 'snack'],
	[/hoofdgerecht|main|diner|dinner/, 'hoofdgerecht']
];

const CATEGORY_VALUES = new Set<string>(CATEGORIES.map((c) => c.value));

/** Zoekt onze categorie in de woorden van de site; anders de terugvalwaarde of hoofdgerecht. */
export function mapCategory(words: string[], fallback?: RecipeCategory): RecipeCategory {
	for (const raw of words) {
		const word = raw.toLowerCase();
		if (CATEGORY_VALUES.has(word)) return word as RecipeCategory;
		for (const [pattern, category] of CATEGORY_WORDS) if (pattern.test(word)) return category;
	}
	return fallback ?? 'hoofdgerecht';
}

/** Overzichtspagina's ("Recepten in 60+ minuten", "15 x pasta") doen zich soms voor als één recept. */
const OVERVIEW_TITLE = /\brecepten\b|^\d+\s*x\s/i;

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function isRecipe(node: Json): boolean {
	const type = node['@type'];
	return Array.isArray(type) ? type.includes('Recipe') : type === 'Recipe';
}

/** Zoekt (diep) naar het eerste Recipe-object. */
function findRecipe(node: unknown, depth = 0): Json | null {
	if (depth > 6) return null;
	if (Array.isArray(node)) {
		for (const item of node) {
			const found = findRecipe(item, depth + 1);
			if (found) return found;
		}
		return null;
	}
	if (!isObject(node)) return null;
	if (isRecipe(node)) return node;
	return findRecipe(node['@graph'], depth + 1) ?? findRecipe(node.mainEntity, depth + 1);
}

function toStrings(value: unknown): string[] {
	if (typeof value === 'string') return value.split(',').map((s) => s.trim()).filter(Boolean);
	if (Array.isArray(value)) return value.flatMap(toStrings);
	return [];
}

/** recipeInstructions in al zijn vormen → losse stappen. */
function steps(value: unknown, depth = 0): string[] {
	if (depth > 5 || value == null) return [];
	if (typeof value === 'string') {
		const text = decodeEntities(value.replace(/<(br|\/p|\/li)[^>]*>/gi, '\n'));
		return text
			.split(/\n+/)
			.map(cleanText)
			.filter(Boolean);
	}
	if (Array.isArray(value)) return value.flatMap((item) => steps(item, depth + 1));
	if (isObject(value)) {
		if (value.itemListElement) return steps(value.itemListElement, depth + 1);
		if (typeof value.text === 'string') return steps(value.text, depth + 1);
		if (typeof value.name === 'string') return steps(value.name, depth + 1);
	}
	return [];
}

/** Het recept uit de JSON-LD van een pagina, of null als er geen bruikbaar recept in staat. */
export function extractRecipe(html: string, url: string, fallbackCategory?: RecipeCategory): RecipeDraft | null {
	const blocks = html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
	for (const [, content] of blocks) {
		let data: unknown;
		try {
			data = JSON.parse(content.trim());
		} catch {
			continue;
		}
		const node = findRecipe(data);
		if (!node) continue;

		const title = typeof node.name === 'string' ? cleanText(node.name) : '';
		const ingredients = (Array.isArray(node.recipeIngredient) ? node.recipeIngredient : [])
			.filter((i): i is string => typeof i === 'string')
			.map(cleanText)
			.filter(Boolean);
		if (!title || ingredients.length === 0 || OVERVIEW_TITLE.test(title)) continue;

		const prepAndCook = (parseIsoDuration(node.prepTime) ?? 0) + (parseIsoDuration(node.cookTime) ?? 0);
		const cookTime = parseIsoDuration(node.totalTime) ?? (prepAndCook > 0 ? prepAndCook : undefined);
		const categoryWords = [...toStrings(node.recipeCategory), ...toStrings(node.keywords)];

		const recipe: RecipeDraft = {
			title,
			category: mapCategory(categoryWords, fallbackCategory),
			ingredients,
			instructions: steps(node.recipeInstructions).join('\n'),
			sourceUrl: url
		};
		const servings = parseYield(node.recipeYield);
		if (servings) recipe.servings = servings;
		if (cookTime) recipe.cookTime = cookTime;
		return recipe;
	}
	return null;
}

/** De url van een afbeelding in schema.org-vorm: tekst, lijst of ImageObject (ook via "@id" in de graph). */
function imageUrl(value: unknown, graph: Json[], depth = 0): string | null {
	if (depth > 4 || value == null) return null;
	if (typeof value === 'string') return value.trim() || null;
	if (Array.isArray(value)) {
		for (const item of value) {
			const found = imageUrl(item, graph, depth + 1);
			if (found) return found;
		}
		return null;
	}
	if (!isObject(value)) return null;
	const direct = value.url ?? value.contentUrl;
	if (typeof direct === 'string' && direct.trim()) return direct.trim();
	const id = value['@id'];
	if (typeof id === 'string') {
		const target = graph.find((node) => node['@id'] === id && node !== value);
		if (target) return imageUrl(target, graph, depth + 1);
	}
	return null;
}

/** Alle objecten in een JSON-LD-blok (voor verwijzingen met "@id"). */
function graphNodes(data: unknown): Json[] {
	if (Array.isArray(data)) return data.flatMap(graphNodes);
	if (!isObject(data)) return [];
	return [data, ...(Array.isArray(data['@graph']) ? data['@graph'].filter(isObject) : [])];
}

/** Absolute https-url, of null. */
function absoluteHttps(src: string, pageUrl: string): string | null {
	try {
		const url = new URL(decodeEntities(src), pageUrl);
		return url.protocol === 'https:' ? url.toString() : null;
	} catch {
		return null;
	}
}

/** De content van een <meta property|name="..."> (in elke volgorde van attributen). */
function metaContent(html: string, names: string[]): string | null {
	for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
		const name = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
		if (!name || !names.includes(name)) continue;
		const content = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1];
		if (content) return content;
	}
	return null;
}

/**
 * De foto van het gerecht op een pagina: eerst de afbeelding uit de receptgegevens,
 * anders de deelafbeelding (og:image / twitter:image). Null als er geen https-foto is.
 */
export function extractImage(html: string, pageUrl: string): string | null {
	const blocks = html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
	for (const [, content] of blocks) {
		let data: unknown;
		try {
			data = JSON.parse(content.trim());
		} catch {
			continue;
		}
		const node = findRecipe(data);
		if (!node) continue;
		const src = imageUrl(node.image, graphNodes(data));
		const url = src ? absoluteHttps(src, pageUrl) : null;
		if (url) return url;
	}
	const meta = metaContent(html, ['og:image', 'og:image:secure_url', 'twitter:image']);
	return meta ? absoluteHttps(meta, pageUrl) : null;
}
