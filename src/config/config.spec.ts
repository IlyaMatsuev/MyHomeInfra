import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveEnv } from './config.ts';

test('resolves references to other config values', () => {
    const env = { A: 1, B: 'x.{{ dns.domain }}', C: '{{ dns.missing }}', D: '{{ a | b }}', E: '{{ dns.empty }}' };
    assert.deepEqual(resolveEnv(env, { dns: { domain: 'example.org', empty: null } }), { A: '1', B: 'x.example.org' });
});
