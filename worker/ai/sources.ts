// De bronnenlijst: alleen van deze sites zoeken we en halen we pagina's op.
import { normalizeDomain } from '../../src/lib/api/domain';
import { MAX_AI_SOURCES } from '../../src/lib/api/types';

export { normalizeDomain };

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
