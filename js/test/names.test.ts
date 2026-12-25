import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkName, cleanName, isValidName, type Options } from '../src/index.ts';

type Fixtures = { valid: string[]; refused: { name: string; reason: string; suggestion: string | null }[] };
const { valid, refused }: Fixtures = JSON.parse(readFileSync(new URL('../../fixtures/names.json', import.meta.url), 'utf8'));

test('names people have', () => {
	for (const name of valid) {
		const result = checkName(name);
		assert.ok(result.ok, `${name}: ${JSON.stringify(result)}`);
		assert.equal(cleanName(name), result.name, name);
	}
});

test('names in disguise, and what to offer instead', () => {
	for (const { name, reason, suggestion } of refused) {
		const result = checkName(name);
		assert.ok(!result.ok, name);
		assert.deepEqual([result.reason, result.suggestion], [reason, suggestion], JSON.stringify(name));
	}
});

test('typing leaves no trace', () => {
	const stored = (name: string) => { const r = checkName(name); return r.ok && r.name; };
	assert.equal(stored('  Ana \u00a0 Lima\n'), 'Ana Lima');
	assert.equal(stored('E\u0301lise'), '\u00c9lise');
	assert.equal(stored('Jean–Luc'), 'Jean-Luc');
	assert.equal(stored('O`Neil'), 'O’Neil');
	assert.equal(stored('سایه\u200c'), 'سایه');
});

test('options', () => {
	assert.equal(isValidName('X', { min: 2 }), false);
	assert.equal(isValidName('bob_martin', { allow: '_' }), true);
	assert.deepEqual(checkName('Louis 14', { digits: false }), { ok: false, reason: 'digit', char: '1', suggestion: 'Louis' });
	assert.equal(isValidName('Анна', { scripts: ['Latin'] }), false);
	assert.equal(isValidName('Zoë', { scripts: ['Latin'] }), true);
	assert.equal(cleanName('Marie-Charlotte de La Fontaine', { max: 24 }), 'Marie-Charlotte de La');
	assert.equal(cleanName('Bartholomew', { max: 4 }), 'Bart');
	assert.throws(() => checkName('Ana', { scripts: ['latin'] }), /latin/);
});

test('whatever comes in, cleanName gives a valid name or null', () => {
	const pool = [...'aéBAоε田カが한محमก็้-\'’.,·・_ 😀★7٣𝓗ⓗｈᴀﾞゞ්ြွှ་ﬁªำ\u0301\u0336\u200c\u200d\u202e\u3164\u0000\ud800'];
	let seed = 1;
	const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
	for (let n = 0; n < 20_000; n++) {
		const name = Array.from({ length: 1 + next(14) }, () => pool[next(pool.length)]).join('');
		const options: Options = { max: 1 + next(12) };
		const cleaned = cleanName(name, options);
		const typed = checkName(name);
		if (typed.ok) assert.deepEqual(checkName(typed.name), typed, JSON.stringify(name));
		if (cleaned === null) continue;
		const result = checkName(cleaned, options);
		assert.ok(result.ok && result.name === cleaned, `${JSON.stringify(name)} → ${JSON.stringify(cleaned)}`);
	}
});

test('a hostile input costs nothing', () => {
	const start = performance.now();
	for (const name of ['a' + '\u0301'.repeat(1e6), '😀'.repeat(1e5), 'a '.repeat(5e5), 'Pа '.repeat(400)]) {
		checkName(name);
		cleanName(name);
	}
	assert.ok(performance.now() - start < 2000);
});
