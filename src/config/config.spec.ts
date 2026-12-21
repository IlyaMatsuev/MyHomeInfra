import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toConfig } from './index.ts';

test('reads the SSH host and the projects', () => {
    const projects = { dir: '~/projects', repos: [{ folder: 'hub', url: 'git@example.org:hub.git', env: { PORT: 1 } }] };
    assert.deepEqual(toConfig({ ssh: { alias: 'home' }, projects }), { sshHost: 'home', projects });
});

test('reports missing values', () => {
    assert.throws(() => toConfig({ ssh: null, projects: {} }), /ssh\.alias/);
});
