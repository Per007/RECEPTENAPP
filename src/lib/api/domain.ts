// Gedeeld door app en Worker: domeinnamen van de bronnenlijst netjes maken.

const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/** "https://www.AH.nl/allerhande" → "ah.nl". Geeft null bij iets dat geen domein is. */
export function normalizeDomain(input: string): string | null {
	let value = input.trim().toLowerCase();
	if (!value) return null;
	value = value.replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/:\d+$/, '');
	value = value.replace(/^www\./, '');
	return DOMAIN.test(value) ? value : null;
}
