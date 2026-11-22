// Wat de app en de Worker over de lijn sturen.
import type { RecipeCategory } from '../db/types';

export const CODE_HEADER = 'X-Receptenboek-Code';

export const MAX_PHOTO_BYTES = 1_500_000;
export const MAX_PHOTOS_PER_RECIPE = 20;
export const MAX_RECIPE_BYTES = 200_000;

export interface ApiErrorBody {
	error: string;
}

export interface NewBookResponse {
	code: string;
}

/** Een recept zoals de server het bewaart: foto's als id's, datums als ISO-tekst. */
export interface RemoteRecipe {
	id: string;
	title: string;
	category: RecipeCategory;
	ingredients?: string[];
	instructions?: string;
	photoIds: string[];
	sourceUrl?: string;
	isFavorite: boolean;
	servings?: number;
	cookTime?: number;
	notes?: string;
	/** 'ai' = automatisch geïmporteerd via GreenPT. */
	origin?: 'ai';
	createdAt: string;
	updatedAt: string;
}

/** Wat de app stuurt bij bewaren. createdAt alleen bij importeren. */
export type RecipeInput = Omit<RemoteRecipe, 'id' | 'updatedAt' | 'createdAt'> & {
	createdAt?: string;
};

export interface RecipeListResponse {
	recipes: RemoteRecipe[];
}

// --- Recepten zoeken met AI (GreenPT) ---

// Sites die de pagina laten ophalen en receptgegevens (schema.org) meesturen.
// AH (ah.nl) en Smulweb blokkeren het ophalen en staan er daarom niet in.
export const DEFAULT_AI_SOURCES = [
	'leukerecepten.nl',
	'24kitchen.nl',
	'jumbo.com',
	'lekkerensimpel.com',
	'uitpaulineskeuken.nl',
	'eefkooktzo.nl'
];
export const MAX_AI_SOURCES = 10;

/** Voorwaarden waarmee gezocht wordt. Alles is optioneel, maar minstens één is nodig. */
export interface AiCriteria {
	ingredients?: string;
	category?: RecipeCategory;
	maxCookTime?: number;
	servings?: number;
	wishes?: string;
}

export interface AiSearchResult {
	title: string;
	url: string;
	snippet: string;
	/** De bron (domein) van de lijst waar dit resultaat bij hoort. */
	source: string;
	/** Tekst van de pagina volgens GreenPT; terugvaloptie als de pagina zelf niet op te halen is. */
	content?: string;
}

/** Wat de app stuurt om één gevonden recept op te halen. */
export interface AiRecipeRequest {
	url: string;
	sources: string[];
	content?: string;
	category?: RecipeCategory;
}

/** Een gevonden recept, nog niet bewaard. */
export interface RecipeDraft {
	title: string;
	category: RecipeCategory;
	ingredients: string[];
	instructions: string;
	servings?: number;
	cookTime?: number;
	sourceUrl: string;
}

export interface AiRecipeResponse {
	recipe: RecipeDraft;
	/** 'structured' = letterlijk uit de receptgegevens van de pagina, 'ai' = omgezet door het taalmodel. */
	method: 'structured' | 'ai';
	/** De foto van het gerecht op die pagina, als die er is. */
	photo?: PhotoCandidate;
}

/** Een gevonden foto van een gerecht. De server ondertekent de url, zodat hij alleen gevonden foto's ophaalt. */
export interface PhotoCandidate {
	imageUrl: string;
	token: string;
	/** De pagina waar de foto op staat. */
	pageUrl: string;
	/** De site (bijv. "jumbo.com"). */
	source: string;
}

export interface AiPhotosRequest {
	title: string;
	sources: string[];
	/** De bronpagina van het recept: daar kijken we eerst. */
	sourceUrl?: string;
}
