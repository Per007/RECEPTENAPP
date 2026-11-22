import { describe, it, expect } from 'vitest';
import { hostAllowed, normalizeDomain, parseSources } from './sources';

describe('normalizeDomain', () => {
	it('haalt protocol, www, pad en hoofdletters weg', () => {
		expect(normalizeDomain('https://www.AH.nl/allerhande')).toBe('ah.nl');
		expect(normalizeDomain(' leukerecepten.nl ')).toBe('leukerecepten.nl');
	});
	it('weigert iets dat geen domein is', () => {
		expect(normalizeDomain('niet een domein')).toBeNull();
		expect(normalizeDomain('localhost')).toBeNull();
		expect(normalizeDomain('')).toBeNull();
	});
});

describe('hostAllowed', () => {
	it('staat het domein en subdomeinen toe', () => {
		expect(hostAllowed('https://www.ah.nl/x', ['ah.nl'])).toBe('ah.nl');
		expect(hostAllowed('https://ah.nl/', ['jumbo.com', 'ah.nl'])).toBe('ah.nl');
	});
	it('laat lookalikes niet door', () => {
		expect(hostAllowed('https://evilah.nl/', ['ah.nl'])).toBeNull();
		expect(hostAllowed('https://ah.nl.evil.com/', ['ah.nl'])).toBeNull();
	});
	it('alleen https', () => {
		expect(hostAllowed('http://ah.nl/', ['ah.nl'])).toBeNull();
		expect(hostAllowed('geen url', ['ah.nl'])).toBeNull();
	});
});

describe('parseSources', () => {
	it('normaliseert en ontdubbelt', () => {
		expect(parseSources(['https://www.ah.nl', 'ah.nl', 'jumbo.com'])).toEqual(['ah.nl', 'jumbo.com']);
	});
	it('weigert te veel, leeg of geen lijst', () => {
		expect(parseSources(Array.from({ length: 11 }, (_, i) => `site${i}.nl`))).toBeNull();
		expect(parseSources([])).toBeNull();
		expect(parseSources('ah.nl')).toBeNull();
		expect(parseSources(['geen domein'])).toBeNull();
	});
});
