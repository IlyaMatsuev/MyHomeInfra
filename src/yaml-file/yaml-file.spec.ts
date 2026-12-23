import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from 'yaml';
import { isValidPath, readValue, setValue } from './index.ts';

const FILE = `# Claude Code
claude:
  # The model's name
  # See the docs
  model:   "sonnet" # default
  timeout: 3600
  debug: false
  token:


# Accounts
github:
- username: first
  # Repositories to watch
  watch_repositories: [one, "two"]
  app: {id: 123456789012345678}
- username: second
mode: 0777
`;

const LIST = `repositories:
  - one
  # The other one
  - "two"
port: 80
`;

test('reads values with the comments above them', () => {
    assert.deepEqual(readValue(FILE, 'claude.model'), { value: 'sonnet', comments: "The model's name\nSee the docs" });
    assert.deepEqual(readValue(FILE, 'claude.timeout'), { value: '3600', comments: '' });
    assert.deepEqual(readValue(FILE, 'claude.debug'), { value: 'false', comments: '' });
    assert.deepEqual(readValue(FILE, 'github.0.watch_repositories'), { value: 'one, two', comments: 'Repositories to watch' });
    assert.deepEqual(readValue(FILE, 'github.1.username'), { value: 'second', comments: '' });
});

test('reads numbers as they are written', () => {
    assert.equal(readValue(FILE, 'mode').value, '0777');
    assert.equal(readValue(FILE, 'github.0.app.id').value, '123456789012345678');
});

test('reads missing values as empty', () => {
    for (const path of ['claude.token', 'claude.other', 'claude.model.name', 'github.5.username', 'other.0.name']) {
        assert.equal(readValue(FILE, path).value, '', path);
    }
    assert.deepEqual(readValue('', 'a.b'), { value: '', comments: '' });
});

test('changes only the given value', () => {
    assert.equal(setValue(FILE, 'claude.model', 'opus'), FILE.replace('"sonnet"', '"opus"'));
    assert.equal(setValue(FILE, 'claude.timeout', '60'), FILE.replace('3600', '60'));
    assert.equal(setValue(FILE, 'claude.token', 'abc'), FILE.replace('token:', 'token: abc'));
    assert.equal(setValue(FILE, 'github.0.app.id', '223456789012345679'), FILE.replace('123456789012345678', '223456789012345679'));
    assert.equal(setValue(FILE, 'github.1.username', 'third'), FILE.replace('second', 'third'));
    assert.equal(setValue('a: # note\nb: 1\n', 'a', 'x'), 'a: x # note\nb: 1\n');
    assert.equal(setValue("a: 'x'\r\nb: 1\r\n", 'a', 'y'), "a: 'y'\r\nb: 1\r\n");
});

test('adds missing values and their parents', () => {
    assert.equal(setValue('', 'claude.model', 'opus'), 'claude:\n  model: opus\n');
    assert.equal(setValue('github:\n', 'github.0.username', 'me'), 'github:\n  - username: me\n');
    assert.equal(setValue('github: []\n', 'github.0.username', 'me'), 'github:\n  - username: me\n');
    assert.equal(setValue('a: 1 # one\nb:\n  c: 2\n', 'b.d.e', '3'), 'a: 1 # one\nb:\n  c: 2\n  d:\n    e: 3\n');
});

test('keeps the type of the current value', () => {
    assert.equal(setValue('a: text\n', 'a', '123'), 'a: "123"\n');
    assert.equal(setValue("a: ''\n", 'a', 'true'), "a: 'true'\n");
    assert.equal(setValue('a: 0644\n', 'a', '0755'), 'a: 0755\n');
    assert.equal(setValue('a: true\n', 'a', 'false'), 'a: false\n');
    assert.throws(() => setValue('a: 1\n', 'a', 'abc'), /number/);
    assert.throws(() => setValue('a: true\n', 'a', 'yes'), /true or false/);
});

test("uses the type of the example's value when there is no current one", () => {
    assert.equal(setValue('a:\n', 'a', '123', { example: 'a: text\n' }), 'a: "123"\n');
    assert.equal(setValue('b: 1\n', 'a', '123', { example: 'a: text\n' }), 'b: 1\na: "123"\n');
    assert.throws(() => setValue('a:\n', 'a', 'abc', { example: 'a: 1\n' }), /number/);
    assert.equal(setValue('a: 1\n', 'a', '2', { example: 'a: text\n' }), 'a: 2\n');
});

test('reads the value as plain YAML without a type', () => {
    assert.strictEqual(parse(setValue('a:\n', 'a', '123456')).a, 123_456);
    assert.strictEqual(parse(setValue('a:\n', 'a', 'true')).a, true);
    assert.equal(setValue('a:\n', 'a', '123456789012345678'), 'a: 123456789012345678\n');
    // They would lose characters as numbers, which breaks a token or a version
    for (const value of ['0123', '12345e67', '3.10', '[a', '{a: 1}', 'a: b', '# a', '*a', '"a"', 'null']) {
        assert.strictEqual(parse(setValue('a:\n', 'a', value)).a, value);
    }
});

test('removes a value', () => {
    assert.equal(setValue('a: "text"\n', 'a', ''), 'a: ""\n');
    assert.strictEqual(parse(setValue('a: 1\nb: 2\n', 'a', '')).a, null);
    assert.deepEqual(parse(setValue(LIST, 'repositories', '', { list: true })), { repositories: [], port: 80 });
});

test('keeps special characters', () => {
    for (const value of [
        'a b',
        'a#b',
        'a #b',
        '$HOME',
        '$&',
        'say "hi"',
        "it's",
        `"it's"`,
        'a\\nb',
        'x: y',
        ' padded ',
        '---',
        'é',
        '%a',
    ]) {
        for (const text of ['a: old\nb: 1\n', 'a: "old"\nb: 1\n', "a: 'old'\nb: 1\n", '{ a: old, b: 1 }\n', 'a: |\n  old\nb: 1\n']) {
            assert.deepEqual(parse(setValue(text, 'a', value)), { a: value, b: 1 }, `${text}${value}`);
        }
    }
    assert.deepEqual(parse(setValue('{ a: old, b: 1 }\n', 'a', 'x, c: 2')), { a: 'x, c: 2', b: 1 });
});

test('quotes text that a YAML 1.1 parser reads as another type', () => {
    for (const value of ['no', 'on', '1:30', '2026-12-23']) {
        assert.equal(setValue('a: text\n', 'a', value), `a: "${value}"\n`);
    }
});

test('changes lists', () => {
    const list = { list: true };
    assert.equal(
        setValue(LIST, 'repositories', ' three,two ,,', list),
        'repositories:\n  - three\n  # The other one\n  - "two"\nport: 80\n',
    );
    assert.equal(setValue('a:\nb: 1\n', 'a', 'x, z', list), 'a:\n  - x\n  - z\nb: 1\n');
    assert.equal(setValue('b: 1\n', 'a.0.c', 'x', list), 'b: 1\na:\n  - c:\n      - x\n');
    assert.deepEqual(parse(setValue('a: [1, 2] # note\n', 'a', '3, 1', list)), { a: [3, 1] });
    assert.match(setValue('a: [1, 2] # note\n', 'a', '3, 1', list), /# note/);
    assert.deepEqual(parse(setValue('a: ["1"]\n', 'a', '1, 2', list)), { a: ['1', '2'] });
    assert.deepEqual(parse(setValue('a: []\n', 'a', '1, 2', { ...list, example: 'a: ["x"]\n' })), { a: ['1', '2'] });
    assert.deepEqual(parse(setValue('a: []\n', 'a', '1, x', list)), { a: [1, 'x'] });
    assert.throws(() => setValue('a: [1]\n', 'a', '1, x', list), /number/);
});

test('keeps the items of a list as they are written', () => {
    const change = (value: string) => setValue('a: [1, "2", no, 3]\n', 'a', value, { list: true });
    assert.equal(change('4, no, 2, 1'), 'a: [ 4, no, "2", 1 ]\n');
    assert.throws(() => setValue('a: [0777]\n', 'a', '0777, 1', { list: true }), /by hand/);
});

test('refuses values of another shape', () => {
    assert.throws(() => setValue(FILE, 'claude', 'x'), /by hand/);
    assert.throws(() => setValue(LIST, 'repositories', 'x'), /by hand/);
    assert.throws(() => setValue(LIST, 'port', '1, 2', { list: true }), /by hand/);
    assert.throws(() => setValue(FILE, 'github', 'x', { list: true }), /by hand/);
    assert.throws(() => setValue('a: ["x, y", z]\n', 'a', 'x', { list: true }), /by hand/);
    assert.throws(() => setValue(FILE, 'claude.model.name', 'x'));
});

test('refuses to change other values', () => {
    // An alias of the changed value
    assert.throws(() => setValue('a: &a x\nb: *a\n', 'a', 'y'), /by hand/);
    assert.throws(() => setValue('a: &a { c: 1 }\nb: { <<: *a }\n', 'a.c', '2'), /by hand/);
    // The "yaml" package would save it as 777, which is another number for a YAML 1.1 parser
    assert.throws(() => setValue('mode: 0777\n', 'a', 'x'), /by hand/);
    assert.throws(() => setValue('a: [{ b: 1 }]\n', 'a.2.b', '1'), /by hand/);
});

test("reports a broken file without showing what's in it", () => {
    const isSafe = (error: Error) => /not valid YAML/.test(error.message) && !error.message.includes('secret');
    assert.throws(() => readValue('token: "secret\nb: 1\n', 'b'), isSafe);
    assert.throws(() => setValue('token: secret: x\nb: 1\n', 'b', '2'), isSafe);
});

test('checks paths', () => {
    for (const path of ['a', 'claude.model', 'github.0.username', 'FTL-conf.a_b']) {
        assert.ok(isValidPath(path), path);
    }
    for (const path of ['', '.', 'a.', '.a', 'a..b', 1, null, undefined, ['a']]) {
        assert.ok(!isValidPath(path), String(path));
    }
});
