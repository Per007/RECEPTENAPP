import { aiRecipe, aiSearch, aiStatus } from './ai/handlers';
import { aiPhoto, aiPhotos } from './ai/photos';
import { authenticate, createBook } from './books';
import { fail, json } from './http';
import { cleanupOrphanPhotos, getPhoto, uploadPhoto } from './photos';
import { createShare, getShare } from './shares';
import {
	deleteAllRecipes,
	deleteRecipe,
	listRecipes,
	saveRecipe,
	setFavorite
} from './recipes';

export interface Env {
	DB: D1Database;
	ASSETS: Fetcher;
	API_LIMITER?: RateLimit;
	/** Strengere grens voor nieuwe receptenboeken, die zonder code kunnen worden gemaakt. */
	BOOK_LIMITER?: RateLimit;
	/** Optioneel: ruimte voor foto's per receptenboek in bytes (voor tests). */
	MAX_BOOK_PHOTO_BYTES?: string;
	/** Geheime sleutel voor GreenPT (wrangler secret / .dev.vars). Zonder sleutel staat AI-zoeken uit. */
	GREENPT_API_KEY?: string;
	/** Grens voor AI-zoekopdrachten per receptenboek, om de GreenPT-kosten te beperken. */
	AI_LIMITER?: RateLimit;
}

const clientKey = (request: Request) => request.headers.get('CF-Connecting-IP') ?? 'unknown';

const ID = '[A-Za-z0-9_-]{1,64}';
const PHOTO = new RegExp(`^/api/photos/(${ID})$`);
const RECIPE = new RegExp(`^/api/recipes/(${ID})$`);
const RECIPE_FAVORITE = new RegExp(`^/api/recipes/(${ID})/favorite$`);
const SHARE = new RegExp(`^/api/shares/(${ID})$`);
const RECIPE_PHOTO = new RegExp(`^/api/recipes/(${ID})/photos/(${ID})$`);

async function handleApi(request: Request, env: Env): Promise<Response> {
	const { pathname } = new URL(request.url);
	const method = request.method;
	let match: RegExpMatchArray | null;

	// Foto's ophalen telt niet mee voor de begrenzing en vraagt geen code.
	if (method === 'GET' && (match = pathname.match(PHOTO))) return getPhoto(env, match[1]);

	// Begrenzing vóór de code-controle, zodat codes raden niet onbeperkt kan.
	if (env.API_LIMITER) {
		const { success } = await env.API_LIMITER.limit({ key: clientKey(request) });
		if (!success) return fail(429, 'rate_limited');
	}

	if (pathname === '/api/books' && method === 'POST') {
		if (env.BOOK_LIMITER) {
			const { success } = await env.BOOK_LIMITER.limit({ key: clientKey(request) });
			if (!success) return fail(429, 'rate_limited');
		}
		return createBook(env);
	}

	// Gedeeld recept openen: zonder code, want de ontvanger heeft misschien geen receptenboek.
	if (method === 'GET' && (match = pathname.match(SHARE))) return getShare(env, match[1]);

	const bookId = await authenticate(request, env);
	if (!bookId) return fail(401, 'unknown_code');

	if (pathname === '/api/book' && method === 'GET') return json({ ok: true });
	if (pathname === '/api/shares' && method === 'POST') return createShare(request, env);

	if (pathname === '/api/ai/status' && method === 'GET') return aiStatus(env);
	// Een gevonden foto ophalen kost geen AI en is ondertekend; die telt niet mee voor de AI-grens.
	if (pathname === '/api/ai/photo' && method === 'POST') return aiPhoto(request, env);
	const aiRoutes: Record<string, (request: Request, env: Env) => Promise<Response>> = {
		'/api/ai/search': aiSearch,
		'/api/ai/recipe': aiRecipe,
		'/api/ai/photos': aiPhotos
	};
	if (method === 'POST' && aiRoutes[pathname]) {
		if (env.AI_LIMITER) {
			const { success } = await env.AI_LIMITER.limit({ key: bookId });
			if (!success) return fail(429, 'rate_limited');
		}
		return aiRoutes[pathname](request, env);
	}
	if (pathname === '/api/recipes' && method === 'GET') return listRecipes(env, bookId);
	if (pathname === '/api/recipes' && method === 'DELETE') return deleteAllRecipes(env, bookId);
	if (method === 'PUT' && (match = pathname.match(RECIPE_FAVORITE))) {
		return setFavorite(request, env, bookId, match[1]);
	}

	if ((match = pathname.match(RECIPE))) {
		if (method === 'PUT') return saveRecipe(request, env, bookId, match[1]);
		if (method === 'DELETE') return deleteRecipe(env, bookId, match[1]);
	}
	if (method === 'PUT' && (match = pathname.match(RECIPE_PHOTO))) {
		return uploadPhoto(request, env, bookId, match[1], match[2]);
	}

	return fail(404, 'not_found');
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
		try {
			return await handleApi(request, env);
		} catch (error) {
			console.error(error);
			return fail(500, 'server_error');
		}
	},

	/** Dagelijks: losse foto's opruimen (zie triggers in wrangler.jsonc). */
	async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
		ctx.waitUntil(cleanupOrphanPhotos(env).then((n) => console.log(`${n} losse foto's opgeruimd`)));
	}
} satisfies ExportedHandler<Env>;
