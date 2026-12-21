/* eslint-disable no-template-curly-in-string -- .env files use the same syntax for references */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEnv } from 'node:util';
import { readVariables, setVariable } from './index.ts';

const FILE = `# General
TZ=

# Tokens, comma-separated
# One per app
KEYS="one,
  two"
PORT=80 # public
PGID=1
PGID=2
`;

test('reads values with the comments above them', () => {
    const variables = Object.fromEntries(readVariables(FILE).map(v => [v.name, v]));
    assert.deepEqual(Object.keys(variables).sort(), ['KEYS', 'PGID', 'PORT', 'TZ']);
    assert.equal(variables.TZ?.value, '');
    assert.equal(variables.KEYS?.value, 'one,\n  two');
    assert.equal(variables.KEYS?.comments, 'Tokens, comma-separated\nOne per app');
    assert.equal(variables.PORT?.value, '80');
    assert.equal(variables.PGID?.value, '2');
});

test('changes only the given variable', () => {
    assert.equal(setVariable(FILE, 'TZ', 'Europe/Amsterdam'), FILE.replace('TZ=', 'TZ=Europe/Amsterdam'));
    assert.equal(setVariable(FILE, 'PORT', '81'), FILE.replace('80 #', '81 #'));
    assert.equal(setVariable(FILE, 'PGID', '3'), FILE.replace(/PGID=./g, 'PGID=3'));
    assert.equal(setVariable(FILE, 'KEYS', 'three'), FILE.replace('"one,\n  two"', 'three'));
});

test('adds a missing variable', () => {
    assert.equal(setVariable('A=1', 'B', '2'), 'A=1\nB=2\n');
    assert.equal(setVariable('', 'B', '2'), 'B=2\n');
});

test('keeps special characters', () => {
    for (const value of ['', 'a b', 'a#b', '$HOME', '$&', 'say "hi"', "it's", 'a\\nb', 'x=y', ' padded ']) {
        assert.equal(parseEnv(setVariable(FILE, 'TZ', value)).TZ, value);
    }
});

test('keeps the comment after the value', () => {
    for (const value of ['', 'old', 'abc#123', '"a # b"', "'a # b'", '"a\nb"', '"a\\"b"']) {
        assert.equal(setVariable(`A=${value} # note\nB=1\n`, 'A', 'x'), 'A=x # note\nB=1\n', value);
    }
    assert.equal(setVariable('A=abc#123\n', 'A', 'x'), 'A=x\n');
});

test('adds single quotes only when they are needed', () => {
    for (const value of ['81', 'Europe/Amsterdam', 'a=b', "it's", '${HOME}/data']) {
        assert.equal(setVariable('A="old"\n', 'A', value), `A=${value}\n`);
    }
    for (const value of ['a b', 'pa$word', 'abc#123', 'a;reboot', 'a&b', '`id`']) {
        assert.equal(setVariable('A="old"\n', 'A', value), `A='${value}'\n`);
    }
});

test('refuses what it cannot save safely', () => {
    assert.throws(() => setVariable(FILE, 'TZ', "it's me"));
    assert.throws(() => setVariable(FILE, 'A-B', '1'));
});

test('ignores lines of other values that look like the variable', () => {
    assert.equal(setVariable('A="x\nB=1\ny"\n', 'B', '2'), 'A="x\nB=1\ny"\nB=2\n');
});
