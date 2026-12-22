import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasAnyScript, describeProject, hasScript } from './index.ts';

test('uses the title and the scripts from the manifest', () => {
    const project = describeProject('my-hub', 'ready', 'title: Hub\nscripts:\n  install_root: true\n');
    assert.equal(project.title, 'Hub');
    assert.equal(hasScript(project, 'install'), true);
    assert.equal(hasScript(project, 'uninstall'), false);
});

test('falls back to the folder name', () => {
    for (const project of [
        describeProject('my-hub', 'missing'),
        describeProject('my-hub', 'ready', ''),
        describeProject('my-hub', 'ready', 'scripts:\n'),
    ]) {
        assert.equal(project.title, 'my-hub');
        assert.equal(hasScript(project, 'install'), false);
    }
});

test('reports a broken manifest instead of failing', () => {
    const project = describeProject('my-hub', 'ready', 'scripts: [');
    assert.equal(project.state, 'invalid');
    assert.ok(project.error);
});

test('reads settings and dependencies', () => {
    const project = describeProject(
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
    assert.deepEqual(project.settings, [
        { name: 'API_KEY', label: 'Key', required: true, secret: true },
        { name: 'TTL', label: 'TTL', required: false, secret: false },
    ]);
    assert.equal(project.dependencies[0]?.title, 'radarr');
    assert.equal(project.dependencies[0]?.envFile, 'configs/.env.radarr');
    assert.deepEqual(project.dependencies[0]?.settings, [{ name: 'PASS', label: 'PASS', required: false, secret: true }]);
    assert.equal(hasAnyScript(project, 'install'), true);
    assert.equal(hasAnyScript(project, 'uninstall'), false);
});

test('knows what is installed', () => {
    const manifest = 'dependencies: [{ name: redis }, { name: my.app }]';
    const readInstalled = (...flags: Array<string>) => {
        const project = describeProject('media', 'ready', manifest, flags.map(flag => `myhome.${flag}\n`).join(''));
        return [project, ...project.dependencies].map(({ installed }) => installed);
    };
    const tracked = 'tracked true';

    assert.deepEqual(readInstalled(), [true, true, true]);
    assert.deepEqual(readInstalled('installed false', 'redis.installed false'), [false, false, true]);
    assert.deepEqual(readInstalled(tracked), [false, false, false]);
    assert.deepEqual(readInstalled(tracked, 'installed true', 'my.app.installed true'), [true, false, true]);
    assert.equal(describeProject('media', 'missing').installed, false);
});

test('refuses settings with typos', () => {
    for (const setting of ['{ name: KEY }', '{ env: KEY, secret: yes }', '{ env: KEY, required: "true" }']) {
        assert.equal(describeProject('media', 'ready', `settings: [${setting}]`).state, 'invalid', setting);
    }
});

test("refuses env files outside the project's folder", () => {
    for (const file of ['/etc/passwd', '../other/.env', 'a/../../x', '']) {
        const manifest = JSON.stringify({ dependencies: [{ name: 'a', envFile: file, settings: [{ env: 'A' }] }] });
        assert.equal(describeProject('media', 'ready', manifest).state, 'invalid', file);
    }
});
