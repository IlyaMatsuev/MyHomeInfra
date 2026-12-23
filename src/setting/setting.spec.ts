import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SettingDefinition } from '@manifest/manifest.interface';
import { changeText, describeSetting, getExamplePath } from './index.ts';

const DEFINITION: SettingDefinition = { name: 'TZ', label: 'Time zone', file: '.env', required: false, secret: false, list: false };

test('finds the example of a file', () => {
    assert.equal(getExamplePath('.env'), '.env.example');
    assert.equal(getExamplePath('configs/.env.radarr'), 'configs/.env.radarr.example');
    assert.equal(getExamplePath('configs/config.yaml'), 'configs/config.example.yaml');
    assert.equal(getExamplePath('my.app/config.yml'), 'my.app/config.example.yml');
});

test('describes a setting with its example', () => {
    const env = { path: '.env', text: '# Current\nTZ=UTC\n', example: '# Hint\nTZ=\n' };
    const { value, exampleValue, comments } = describeSetting(DEFINITION, env);
    assert.deepEqual([value, exampleValue, comments], ['UTC', '', 'Hint']);

    const yaml = { path: 'a.yaml', text: '# Current\ntz:\n', example: 'tz: UTC\n' };
    const setting = describeSetting({ ...DEFINITION, name: 'tz', file: 'a.yaml' }, yaml);
    assert.deepEqual([setting.value, setting.exampleValue, setting.comments], ['', 'UTC', 'Current']);
});

test('changes a setting in the format of its file', () => {
    const env = describeSetting(DEFINITION, { path: '.env', text: 'TZ=\n', example: '' });
    assert.equal(changeText(env, '1'), 'TZ=1\n');

    const yaml = { path: 'a.yaml', text: 'tz:\n', example: 'tz: [text]\n' };
    const setting = describeSetting({ ...DEFINITION, name: 'tz', file: 'a.yaml', list: true }, yaml);
    assert.equal(changeText(setting, '1, 2'), 'tz:\n  - "1"\n  - "2"\n');
});

test('tells which file is broken', () => {
    const definition = { ...DEFINITION, name: 'tz', file: 'a.yaml' };
    assert.throws(() => describeSetting(definition, { path: 'a.yaml', text: 'tz: [', example: '' }), /^Error: a\.yaml: not valid YAML/);
    assert.throws(
        () => describeSetting(definition, { path: 'a.yaml', text: '', example: 'tz: [' }),
        /^Error: a\.example\.yaml: not valid YAML/,
    );
});
