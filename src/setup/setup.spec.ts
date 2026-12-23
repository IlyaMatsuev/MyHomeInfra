import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { fillConfig } from './index.ts';

const example = readFileSync('group_vars/homelab/config.yaml.example', 'utf8');

test('fills in the config and changes nothing else', () => {
    const values = { alias: 'lab', server_ip: '10.0.0.2', server_user: '007', domain: 'lab.example.org', public_port: 2222 };
    const config = fillConfig(example, values);

    const { domain, ...ssh } = values;
    assert.deepEqual(parse(config), { ...parse(example), dns: { domain }, ssh });
    assert.equal(config.split('\n').length, example.split('\n').length);
});

test('keeps the example values for what was not answered', () => {
    const config = fillConfig(example, { server_ip: '10.0.0.2', domain: undefined });
    assert.deepEqual(parse(config), { ...parse(example), ssh: { ...parse(example).ssh, server_ip: '10.0.0.2' } });
});
