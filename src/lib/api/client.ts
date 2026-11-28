import { getBookCode } from '$lib/stores/book';
import type { SharedRecipe } from '$lib/recipe/share';
import {
	CODE_HEADER,
	type AiCriteria,
	type AiPhotosRequest,
	type AiRecipeRequest,
	type AiRecipeResponse,
	type AiSearchResult,
	type NewBookResponse,
	type PhotoCandidate,
	type RecipeInput,
	type RecipeListResponse,
	type RemoteRecipe
} from './types';

/** Na zoveel tijd zonder antwoord geldt de server als niet bereikbaar. Foto's kunnen groot zijn. */
const REQUEST_TIMEOUT_MS = 30_000;

/** De server is niet bereikbaar (geen internet, of wifi zonder verbinding). */
export class OfflineError extends Error {
	constructor() {
		super('Geen verbinding met de server');
		this.name = 'OfflineError';
	}
}

/** De server gaf een foutantwoord. */
export class ApiError extends Error {
	constructor(
		public status: number,
		public code: string
	) {
		super(`Serverfout ${status}: ${code}`);
		this.name = 'ApiError';
	}
}

interface RequestOptions {
	method?: string;
	body?: BodyInit;
	contentType?: string;
	/** De code die meegaat; null stuurt geen code mee. Standaard de opgeslagen code. */
	code?: string | null;
	/** Na zoveel ms geldt de server als niet bereikbaar. Standaard REQUEST_TIMEOUT_MS. */
	timeoutMs?: number;
}

async function request(path: string, options: RequestOptions = {}): Promise<Response> {
	const headers: Record<string, string> = {};
	const code = options.code === undefined ? getBookCode() : options.code;
	if (code) headers[CODE_HEADER] = code;
	if (options.contentType) headers['Content-Type'] = options.contentType;

	let response: Response;
	try {
		response = await fetch(path, {
			method: options.method ?? 'GET',
			headers,
			body: options.body,
			// Wifi zonder verbinding kan een aanvraag eindeloos laten hangen.
			signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS)
		});
	} catch {
		throw new OfflineError();
	}

	if (!response.ok) {
		let errorCode = 'unknown';
		try {
			const body = (await response.json()) as { error?: unknown };
			if (typeof body.error === 'string') errorCode = body.error;
		} catch {
			// Geen JSON, bijvoorbeeld een foutpagina van het netwerk.
		}
		throw new ApiError(response.status, errorCode);
	}
	return response;
}

export async function createBook(): Promise<string> {
	const response = await request('/api/books', { method: 'POST', code: null });
	return ((await response.json()) as NewBookResponse).code;
}

/** Bestaat deze code? Andere fouten dan "onbekend" worden doorgegooid. */
export async function checkCode(code: string): Promise<boolean> {
	try {
		await request('/api/book', { code });
		return true;
	} catch (error) {
		if (error instanceof ApiError && error.status === 401) return false;
		throw error;
	}
}

export async function listRecipes(): Promise<RemoteRecipe[]> {
	const response = await request('/api/recipes');
	return ((await response.json()) as RecipeListResponse).recipes;
}

export async function saveRecipe(id: string, input: RecipeInput): Promise<RemoteRecipe> {
	const response = await request(`/api/recipes/${id}`, {
		method: 'PUT',
		body: JSON.stringify(input),
		contentType: 'application/json'
	});
	return (await response.json()) as RemoteRecipe;
}

/** Alle recepten van het receptenboek in één keer verwijderen. */
export async function removeAllRecipes(): Promise<void> {
	await request('/api/recipes', { method: 'DELETE' });
}

/** Alleen de favoriet wijzigen; de rest van het recept blijft zoals het op de server staat. */
export async function setFavorite(id: string, isFavorite: boolean): Promise<RemoteRecipe> {
	const response = await request(`/api/recipes/${id}/favorite`, {
		method: 'PUT',
		body: JSON.stringify({ isFavorite }),
		contentType: 'application/json'
	});
	return (await response.json()) as RemoteRecipe;
}

/**
 * Bewaart een recept om te delen; geeft de korte code voor de deellink.
 * Korte wachttijd: het deelmenu van de telefoon moet snel na de tik openen.
 */
export async function createShare(recipe: SharedRecipe): Promise<string> {
	const response = await request('/api/shares', {
		method: 'POST',
		body: JSON.stringify(recipe),
		contentType: 'application/json',
		timeoutMs: 4_000
	});
	return ((await response.json()) as { id: string }).id;
}

/** Een gedeeld recept ophalen; null als de code onbekend is. */
export async function getShare(id: string): Promise<SharedRecipe | null> {
	try {
		const response = await request(`/api/shares/${encodeURIComponent(id)}`);
		return ((await response.json()) as { recipe: SharedRecipe }).recipe;
	} catch (error) {
		if (error instanceof ApiError && error.status === 404) return null;
		throw error;
	}
}

export async function removeRecipe(id: string): Promise<void> {
	await request(`/api/recipes/${id}`, { method: 'DELETE' });
}

function dataUrlToBlob(dataUrl: string): Blob {
	const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return new Blob([bytes], { type: 'image/jpeg' });
}

function bytesToDataUrl(bytes: Uint8Array): string {
	let binary = '';
	const chunk = 0x8000; // in stukken, anders loopt de aanroep vast op grote foto's
	for (let i = 0; i < bytes.length; i += chunk) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
	}
	return `data:image/jpeg;base64,${btoa(binary)}`;
}

export async function uploadPhoto(
	recipeId: string,
	photoId: string,
	dataUrl: string
): Promise<void> {
	await request(`/api/recipes/${recipeId}/photos/${photoId}`, {
		method: 'PUT',
		body: dataUrlToBlob(dataUrl)
	});
}

export async function downloadPhoto(photoId: string): Promise<string> {
	const response = await request(`/api/photos/${photoId}`, { code: null });
	return bytesToDataUrl(new Uint8Array(await response.arrayBuffer()));
}

// --- Recepten zoeken met AI (GreenPT) ---

/** Heeft de server een GreenPT-sleutel? */
export async function aiStatus(): Promise<boolean> {
	const response = await request('/api/ai/status');
	return ((await response.json()) as { available: boolean }).available;
}

export async function aiSearch(criteria: AiCriteria, sources: string[]): Promise<AiSearchResult[]> {
	const response = await request('/api/ai/search', {
		method: 'POST',
		body: JSON.stringify({ criteria, sources }),
		contentType: 'application/json'
	});
	return ((await response.json()) as { results: AiSearchResult[] }).results;
}

export async function aiRecipe(input: AiRecipeRequest): Promise<AiRecipeResponse> {
	const response = await request('/api/ai/recipe', {
		method: 'POST',
		body: JSON.stringify(input),
		contentType: 'application/json'
	});
	return (await response.json()) as AiRecipeResponse;
}

/** Zoekt foto's van een gerecht op de bronnen (en de eigen bronpagina van het recept). */
export async function aiPhotos(input: AiPhotosRequest): Promise<PhotoCandidate[]> {
	const response = await request('/api/ai/photos', {
		method: 'POST',
		body: JSON.stringify(input),
		contentType: 'application/json'
	});
	return ((await response.json()) as { photos: PhotoCandidate[] }).photos;
}

/** Haalt een gevonden foto op via de server. */
export async function aiPhoto(photo: PhotoCandidate): Promise<Blob> {
	const response = await request('/api/ai/photo', {
		method: 'POST',
		body: JSON.stringify({ url: photo.imageUrl, token: photo.token }),
		contentType: 'application/json'
	});
	return response.blob();
}
