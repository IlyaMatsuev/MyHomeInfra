import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canRunCustomScripts, hasAnyScript, describeProject, hasScript } from './index.ts';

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
  files: [.env, ./configs/config.yaml, &app app/.env, other.yml]
  vars:
    - { label: Key, env: API_KEY, required: true, secret: true }
    - { env: TTL, file: *app }
    - { yaml: github.0.repositories, list: true }
    - { label: Name, yaml: name, file: other.yml }
dependencies:
  - name: radarr
    settings:
      vars: [{ env: PASS, secret: true }]
    scripts: { install: 'true' }
  - name: sonarr
    settings:
      files: [sonarr/config.yaml]
  - name: redis
`,
    );
    const defaults = { required: false, secret: false, list: false, options: [] };
    assert.equal(project.error, undefined);
    assert.deepEqual(project.files, ['.env', 'configs/config.yaml', 'app/.env', 'other.yml']);
    assert.deepEqual(project.settings, [
        { ...defaults, name: 'API_KEY', label: 'Key', file: '.env', required: true, secret: true },
        { ...defaults, name: 'TTL', label: 'TTL', file: 'app/.env' },
        { ...defaults, name: 'github.0.repositories', label: 'github.0.repositories', file: 'configs/config.yaml', list: true },
        { ...defaults, name: 'name', label: 'Name', file: 'other.yml' },
    ]);

    const [radarr, sonarr, redis] = project.dependencies;
    assert.equal(radarr?.title, 'radarr');
    assert.deepEqual(radarr?.files, ['.env']);
    assert.deepEqual(radarr?.settings, [{ ...defaults, name: 'PASS', label: 'PASS', file: '.env', secret: true }]);
    assert.deepEqual([sonarr?.files, sonarr?.settings], [['sonarr/config.yaml'], []]);
    assert.deepEqual([redis?.files, redis?.settings], [[], []]);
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
    for (const setting of [
        '{ name: KEY }',
        '{ env: KEY, yaml: key }',
        '{ env: A-B }',
        '{ yaml: a..b }',
        '{ env: KEY, secret: yes }',
        '{ env: KEY, required: "true" }',
        '{ yaml: key, list: 1 }',
        '{ env: KEY, file: other.env }',
        '{ env: KEY, file: config.yaml }',
        '{ yaml: key, file: .env }',
    ]) {
        const manifest = `settings: { files: [.env, config.yaml], vars: [${setting}] }`;
        assert.equal(describeProject('media', 'ready', manifest).state, 'invalid', setting);
    }
});

test('reads the options of a setting', () => {
    const manifest = `settings:
  vars:
    - env: LOG_LEVEL
      options: [{ label: Everything, value: debug }, { value: info }, { label: Default, value: '' }, { value: 1 }, { value: true }]
`;
    assert.deepEqual(describeProject('media', 'ready', manifest).settings[0]?.options, [
        { label: 'Everything', value: 'debug' },
        { label: 'info', value: 'info' },
        { label: 'Default', value: '' },
        { label: '1', value: '1' },
        { label: 'true', value: 'true' },
    ]);
});

test('refuses options that can not be picked', () => {
    for (const setting of [
        'options: { value: a }',
        'options: [a]',
        'options: [{ label: A }]',
        'options: [{ value: [a] }]',
        "options: [{ value: '' }], required: true",
        'options: [{ value: a }], list: true',
        'options: [{ value: a }], secret: true',
    ]) {
        const { error = '' } = describeProject('media', 'ready', `settings: { vars: [{ env: KEY, ${setting} }] }`);
        assert.match(error, /option/, setting);
    }
});

test('refuses settings without a file of their type', () => {
    for (const settings of ['{ vars: [{ yaml: key }] }', '{ files: [config.yaml], vars: [{ env: KEY }] }']) {
        assert.match(describeProject('media', 'ready', `settings: ${settings}`).error ?? '', /files/, settings);
    }
});

test('refuses the old format of settings', () => {
    for (const settings of ['[{ env: KEY }]', '[]', 'text']) {
        assert.match(describeProject('media', 'ready', `settings: ${settings}`).error ?? '', /"files" and "vars"/, settings);
    }
});

test("refuses files outside the project's folder", () => {
    for (const file of ['/etc/passwd', '../other/.env', 'a/../../x', '']) {
        const manifest = JSON.stringify({ dependencies: [{ name: 'a', settings: { files: [file] } }] });
        assert.equal(describeProject('media', 'ready', manifest).state, 'invalid', file);
    }
});

test('reads the custom scripts of the project and its dependencies', () => {
    const manifest = `scripts:
  install: 'true'
  custom:
    - { description: Start the watcher, run: npm run watcher }
    - { description: Update once, run: npm run update }
dependencies:
  - name: redis
    scripts:
      custom: [{ description: Flush, run: redis-cli flushall }]
  - { name: radarr, scripts: { custom: } }
  - name: sonarr
`;
    const project = describeProject('media', 'ready', manifest);
    assert.equal(project.error, undefined);
    assert.deepEqual(
        [project, ...project.dependencies].map(({ scripts }) => scripts.custom),
        [
            [
                { description: 'Start the watcher', run: 'npm run watcher' },
                { description: 'Update once', run: 'npm run update' },
            ],
            [{ description: 'Flush', run: 'redis-cli flushall' }],
            [],
            [],
        ],
    );
    assert.equal(hasScript(project, 'install'), true);
});

test('refuses broken custom scripts', () => {
    const missing = /every custom script needs a "description" and a "run"/;
    for (const [custom, message] of [
        ['{ description: Update, run: npm run update }', /"scripts.custom" has to be a list/],
        ['npm run update', /"scripts.custom" has to be a list/],
        ['[{ run: npm run update }]', missing],
        ['[{ description: Update }]', /every custom script needs .*: Update$/],
        ["[{ description: '', run: npm run update }]", missing],
        ["[{ description: Update, run: ' ' }]", missing],
        ['[{ description: Update, run: [npm run update] }]', missing],
        ['[npm run update]', missing],
        ['[null]', missing],
    ] as const) {
        for (const manifest of [`scripts: { custom: ${custom} }`, `dependencies: [{ name: a, scripts: { custom: ${custom} } }]`]) {
            const { state, error = '' } = describeProject('media', 'ready', manifest);
            assert.equal(state, 'invalid', manifest);
            assert.match(error, message, manifest);
        }
    }
});

test('runs custom scripts only when nothing is left to install', () => {
    const canRun = (scripts: string, installed: boolean) =>
        canRunCustomScripts(describeProject('media', 'ready', `scripts: { ${scripts} }`, `myhome.installed ${installed}`));

    assert.equal(canRun('install: a', false), false);
    assert.equal(canRun('uninstall_root: a', false), false);
    assert.equal(canRun('install: a', true), true);
    assert.equal(canRun('after_install: a', false), true);
});
