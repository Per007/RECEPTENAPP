// De bronnenlijst: alleen van deze sites zoeken we en halen we pagina's op.
import { MAX_AI_SOURCES } from '../../src/lib/api/types';

const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/** "https://www.AH.nl/allerhande" → "ah.nl". Geeft null bij iets dat geen domein is. */
export function normalizeDomain(input: string): string | null {
	let value = input.trim().toLowerCase();
	if (!value) return null;
	value = value.replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/:\d+$/, '');
	value = value.replace(/^www\./, '');
	return DOMAIN.test(value) ? value : null;
}

/** Geeft de bron waar de https-url bij hoort (domein of subdomein), anders null. */
export function hostAllowed(url: string, sources: string[]): string | null {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return null;
	}
	if (parsed.protocol !== 'https:') return null;
	const host = parsed.hostname.toLowerCase();
	return sources.find((source) => host === source || host.endsWith(`.${source}`)) ?? null;
}

/** Controleert en normaliseert een meegestuurde bronnenlijst. Null als die niet klopt. */
export function parseSources(value: unknown): string[] | null {
	if (!Array.isArray(value) || value.length === 0 || value.length > MAX_AI_SOURCES) return null;
	const result: string[] = [];
	for (const item of value) {
		if (typeof item !== 'string') return null;
		const domain = normalizeDomain(item);
		if (!domain) return null;
		if (!result.includes(domain)) result.push(domain);
	}
	return result;
}
