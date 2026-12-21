import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toConfig } from './index.ts';

test('passes env values as text, without the empty ones', () => {
    const repo = { folder: 'hub', url: 'git@example.org:hub.git' };
    const { repos } = toConfig({
        ssh: { alias: 'home' },
        projects: { dir: '~/projects', repos: [{ ...repo, env: { PORT: 1, DOMAIN: 'example.org', EMPTY: null } }, repo] },
    });
    assert.deepEqual(repos, [
        { ...repo, env: { PORT: '1', DOMAIN: 'example.org' } },
        { ...repo, env: {} },
    ]);
});

test('reports missing values', () => {
    assert.throws(() => toConfig({ ssh: null, projects: {} }), /ssh\.alias/);
});
