import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toConfig } from './index.ts';

test('reads the SSH host, the domain and the projects', () => {
    const ssh = { alias: 'home', server_ip: '10.0.0.2' };
    const projects = { dir: '~/projects', repos: [{ folder: 'hub', url: 'git@example.org:hub.git', env: { PORT: 1 } }] };
    const expected = { sshHost: 'home', ssh, domain: 'example.org', projects };
    assert.deepEqual(toConfig({ ssh, dns: { domain: 'example.org' }, projects }), expected);
});

test('reports missing values', () => {
    assert.throws(() => toConfig({ ssh: null, projects: {} }), /ssh\.alias/);
});
