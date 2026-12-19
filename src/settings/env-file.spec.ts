/* eslint-disable no-template-curly-in-string -- .env files use the same syntax for references */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEnv } from 'node:util';
import { readVariables, setVariable } from './env-file.ts';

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
    assert.deepEqual(Object.keys(variables), ['TZ', 'KEYS', 'PORT', 'PGID']);
    assert.equal(variables.TZ?.value, '');
    assert.equal(variables.KEYS?.value, 'one,\n  two');
    assert.equal(variables.KEYS?.description, 'Tokens, comma-separated\nOne per app');
    assert.equal(variables.PORT?.value, '80');
    assert.equal(variables.PGID?.value, '2');
});

test('changes only the given variable', () => {
    assert.equal(setVariable(FILE, 'TZ', 'Europe/Amsterdam'), FILE.replace('TZ=', 'TZ=Europe/Amsterdam'));
    assert.equal(setVariable(FILE, 'PORT', '81'), FILE.replace('80 #', '81 #'));
    assert.equal(setVariable(FILE, 'PGID', '3'), FILE.replace('PGID=2', 'PGID=3'));
    assert.equal(setVariable(FILE, 'KEYS', 'three'), FILE.replace('"one,\n  two"', 'three'));
});

test('adds a missing variable', () => {
    // The second line looks like the variable, but it's a part of another value
    assert.equal(setVariable('A="x\nB=1\ny"\n', 'B', '2'), 'A="x\nB=1\ny"\nB=2\n');
    assert.equal(setVariable('A=1', 'B', '2'), 'A=1\nB=2\n');
    assert.equal(setVariable('', 'B', '2'), 'B=2\n');
});

test('keeps special characters', () => {
    for (const value of ['', 'a b', 'a#b', '$HOME', '$&', 'say "hi"', "it's", 'a\\nb', 'x=y', ' padded ']) {
        assert.equal(parseEnv(setVariable(FILE, 'TZ', value)).TZ, value);
    }
});

test('treats # as a comment only after a space', () => {
    assert.equal(setVariable('A= # note\n', 'A', 'x'), 'A=x # note\n');
    assert.equal(readVariables('A=abc#123 # note\n')[0]?.value, 'abc#123');
    assert.equal(setVariable('A=abc#123 # note\n', 'A', 'new'), 'A=new # note\n');
});

test('keeps references to other variables, but not new ones', () => {
    assert.equal(setVariable('A=${HOME}/data\n', 'A', '${HOME}/my data'), 'A="${HOME}/my data"\n');
    assert.equal(setVariable('A=old\n', 'A', 'pa${x}'), "A='pa${x}'\n");
});

test('quotes what a shell would run', () => {
    assert.equal(setVariable('A=\n', 'A', 'a;reboot'), "A='a;reboot'\n");
    assert.throws(() => setVariable('A=\n', 'A', "it's `reboot`"));
});

test('refuses what it cannot save safely', () => {
    assert.throws(() => setVariable(FILE, 'TZ', `'"`));
    assert.throws(() => setVariable(FILE, 'A-B', '1'));
});
