import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canInstall, canUninstall, describeService, has } from './manifest.js';

test('uses the title and the scripts from the manifest', () => {
  const service = describeService('my-hub', 'ready', 'menu:\n  title: Hub\nscripts:\n  install_root: true\n');
  assert.equal(service.title, 'Hub');
  assert.equal(has(service, 'install'), true);
  assert.equal(has(service, 'uninstall'), false);
});

test('falls back to the folder name', () => {
  for (const service of [
    describeService('my-hub', 'missing'),
    describeService('my-hub', 'ready', ''),
    describeService('my-hub', 'ready', 'scripts:\n')
  ]) {
    assert.equal(service.title, 'my-hub');
    assert.equal(has(service, 'install'), false);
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
    `menu:
  settings:
    - { label: Key, env: API_KEY, required: true, secret: true }
    - { env: TTL }
  dependencies:
    - name: radarr
      configs: [{ file: ./configs/.env.radarr, secret: [PASS] }]
      scripts: { install: 'true' }
`
  );
  assert.deepEqual(service.files[0].variables, [
    { name: 'API_KEY', label: 'Key', required: true, secret: true },
    { name: 'TTL', label: 'TTL', required: false, secret: false }
  ]);
  assert.equal(service.dependencies[0].title, 'radarr');
  assert.equal(service.dependencies[0].files[0].file, 'configs/.env.radarr');
  assert.equal(canInstall(service), true);
  assert.equal(canUninstall(service), false);
});

test("refuses configs outside the project's folder", () => {
  for (const file of ['/etc/passwd', '../other/.env', 'a/../../x', '']) {
    const manifest = JSON.stringify({ menu: { dependencies: [{ name: 'a', configs: [{ file }] }] } });
    assert.equal(describeService('media', 'ready', manifest).state, 'invalid', file);
  }
});
