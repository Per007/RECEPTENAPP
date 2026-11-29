// Een apparaat koppelen aan een receptenboek, of weer ontkoppelen.
import { writable } from 'svelte/store';
import * as api from '$lib/api/client';
import { OfflineError } from '$lib/api/client';
import { isValidCodeShape, normalizeCode } from '$lib/api/code';
import * as db from '$lib/db/database';
import { clearBookCode, setBookCode } from './book';
import { loadRecipes, recipes } from './recipes';

export type LinkResult = 'ok' | 'unknown' | 'offline' | 'error';

export const LINK_MESSAGES: Record<Exclude<LinkResult, 'ok'>, string> = {
	unknown: 'Deze code kennen we niet. Controleer de code en probeer het opnieuw.',
	offline: 'Voor de eerste keer instellen is internet nodig.',
	error: 'Dat is niet gelukt. Probeer het over een minuut opnieuw.'
};

/** Melding die het welkomstscherm toont, bijvoorbeeld na een mislukte QR-koppeling. */
export const linkMessage = writable<string | null>(null);

/**
 * Welkom-adres dat onthoudt waar je heen wilde (bijv. een gedeeld recept),
 * zodat je daar na het maken of koppelen van een receptenboek alsnog uitkomt.
 */
export function welcomeUrl(base: string, target: URL): string {
	const path = target.pathname.replace(/\/$/, '');
	if (path === base) return `${base}/welkom`;
	return `${base}/welkom?terug=${encodeURIComponent(target.pathname + target.search)}`;
}

/** Waar je heen gaat na het welkomstscherm; alleen paden binnen de app. */
export function returnPath(base: string, welcome: URL): string {
	const terug = welcome.searchParams.get('terug');
	if (terug?.startsWith(`${base}/`) && new URL(terug, welcome).origin === welcome.origin) {
		return terug;
	}
	return `${base}/`;
}

function failure(error: unknown): LinkResult {
	return error instanceof OfflineError ? 'offline' : 'error';
}

/** De lokale kopie hoort bij het vorige receptenboek; begin schoon met het nieuwe. */
async function switchTo(code: string): Promise<void> {
	await db.clearRecipes();
	recipes.set([]);
	setBookCode(code);
	await loadRecipes();
}

export async function startNewBook(): Promise<LinkResult> {
	let code: string;
	try {
		code = await api.createBook();
	} catch (error) {
		return failure(error);
	}
	await switchTo(code);
	return 'ok';
}

export async function linkWithCode(input: string): Promise<LinkResult> {
	const code = normalizeCode(input);
	if (!isValidCodeShape(code)) return 'unknown';

	try {
		if (!(await api.checkCode(code))) return 'unknown';
	} catch (error) {
		return failure(error);
	}
	await switchTo(code);
	return 'ok';
}

/** De recepten op de server blijven bestaan; alleen dit apparaat vergeet ze. */
export async function unlinkDevice(): Promise<void> {
	await db.clearRecipes();
	clearBookCode();
	recipes.set([]);
}
