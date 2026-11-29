// Recepten delen via een link (bijv. WhatsApp of Signal).
//
// Normaal bewaart de server het recept en bevat de link alleen een korte code:
// ?s=<10 tekens>. Lukt dat niet (bijv. offline), dan zit het recept in de link
// zelf, als gecomprimeerde JSON in base64url. Ook dan bestaat de waarde alleen
// uit A-Z a-z 0-9 - _ , zodat WhatsApp de link niet afkapt.
//
// Formaat van ?r=:  'z' + base64url(deflate-raw(JSON))  of, zonder
// CompressionStream, 'j' + base64url(JSON). Oude links gebruiken ?data=<JSON>.
import type { Recipe } from '$lib/db/types';
import { createShare, getShare, OfflineError } from '$lib/api/client';

export type SharedRecipe = Pick<Recipe, 'title' | 'category'> &
	Partial<
		Pick<Recipe, 'ingredients' | 'instructions' | 'servings' | 'cookTime' | 'notes' | 'sourceUrl' | 'origin'>
	>;

function toBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
	const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
	return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
	const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
	return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeSharedRecipe(recipe: SharedRecipe): Promise<string> {
	const json = new TextEncoder().encode(JSON.stringify(recipe));
	if (typeof CompressionStream !== 'undefined') {
		return 'z' + toBase64Url(await pipe(json, new CompressionStream('deflate-raw')));
	}
	return 'j' + toBase64Url(json);
}

/** Korte deellink via de server (`?s=…`); offline of bij een fout de lange link (`?r=…`). */
export async function createShareUrl(pageUrl: string, recipe: SharedRecipe): Promise<string> {
	try {
		return `${pageUrl}?s=${await createShare(recipe)}`;
	} catch {
		return buildShareUrl(pageUrl, recipe);
	}
}

/** Lange deellink met het hele recept erin, bijv. `https://…/recepten/shared?r=z…`. */
export async function buildShareUrl(pageUrl: string, recipe: SharedRecipe): Promise<string> {
	return `${pageUrl}?r=${await encodeSharedRecipe(recipe)}`;
}

function asSharedRecipe(value: unknown): SharedRecipe | null {
	if (!value || typeof value !== 'object') return null;
	const r = value as Record<string, unknown>;
	if (typeof r.title !== 'string' || !r.title || typeof r.category !== 'string' || !r.category) return null;
	return r as unknown as SharedRecipe;
}

const SHARE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Leest het recept uit de query van een deellink; null als de link kapot of onbekend is.
 * Gooit OfflineError als een korte link niet kan worden opgehaald.
 */
export async function readSharedRecipe(params: URLSearchParams): Promise<SharedRecipe | null> {
	const s = params.get('s');
	if (s !== null) {
		if (!SHARE_ID.test(s)) return null;
		try {
			return asSharedRecipe(await getShare(s));
		} catch (error) {
			if (error instanceof OfflineError) throw error;
			return null;
		}
	}
	try {
		const r = params.get('r');
		if (r) {
			const bytes = fromBase64Url(r.slice(1));
			const json =
				r[0] === 'z' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : r[0] === 'j' ? bytes : null;
			return json ? asSharedRecipe(JSON.parse(new TextDecoder().decode(json))) : null;
		}
		const data = params.get('data');
		return data ? asSharedRecipe(JSON.parse(data)) : null;
	} catch {
		return null;
	}
}
