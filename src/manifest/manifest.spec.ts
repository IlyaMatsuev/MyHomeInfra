import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canRun, describeService, hasScript } from './manifest.ts';

test('uses the title and the scripts from the manifest', () => {
    const service = describeService('my-hub', 'ready', 'title: Hub\nscripts:\n  install_root: true\n');
    assert.equal(service.title, 'Hub');
    assert.equal(hasScript(service, 'install'), true);
    assert.equal(hasScript(service, 'uninstall'), false);
});

test('falls back to the folder name', () => {
    for (const service of [
        describeService('my-hub', 'missing'),
        describeService('my-hub', 'ready', ''),
        describeService('my-hub', 'ready', 'scripts:\n'),
    ]) {
        assert.equal(service.title, 'my-hub');
        assert.equal(hasScript(service, 'install'), false);
    }
});

test('reports a broken manifest instead of failing', () => {
    const service = describeService('my-hub', 'ready', 'scripts: [');
    assert.equal(service.state, 'invalid');
    assert.ok(service.error);
});

test('reads settings and dependencies', () => {
    const service = describeService(
        'media',
        'ready',
        `settings:
  - { label: Key, env: API_KEY, required: true, secret: true }
  - { env: TTL }
dependencies:
  - name: radarr
    envFile: ./configs/.env.radarr
    settings: [{ env: PASS, secret: true }]
    scripts: { install: 'true' }
`,
    );
    assert.deepEqual(service.files[0]?.variables, [
        { name: 'API_KEY', label: 'Key', required: true, secret: true },
        { name: 'TTL', label: 'TTL', required: false, secret: false },
    ]);
    assert.equal(service.dependencies[0]?.title, 'radarr');
    assert.deepEqual(service.dependencies[0]?.files, [
        {
            file: 'configs/.env.radarr',
            example: 'configs/.env.radarr.example',
            variables: [{ name: 'PASS', label: 'PASS', required: false, secret: true }],
        },
    ]);
    assert.equal(canRun(service, 'install'), true);
    assert.equal(canRun(service, 'uninstall'), false);
});

test('refuses settings with typos', () => {
    for (const setting of ['{ name: KEY }', '{ env: KEY, secret: yes }', '{ env: KEY, required: "true" }']) {
        assert.equal(describeService('media', 'ready', `settings: [${setting}]`).state, 'invalid', setting);
    }
});

test("refuses env files outside the project's folder", () => {
    for (const file of ['/etc/passwd', '../other/.env', 'a/../../x', '']) {
        const manifest = JSON.stringify({ dependencies: [{ name: 'a', envFile: file, settings: [{ env: 'A' }] }] });
        assert.equal(describeService('media', 'ready', manifest).state, 'invalid', file);
    }
});
