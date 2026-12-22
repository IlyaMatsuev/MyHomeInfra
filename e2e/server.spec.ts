import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runOnVm, runPlaybook } from './vm/index.ts';

const SERVER_ARGS = ['site.yaml', '--tags', 'base,ssh'];

test('sets up a fresh server', () => {
    const { success, output } = runPlaybook(...SERVER_ARGS);
    assert.ok(success, output);
});

test('changes nothing on the second run', () => {
    const { success, output } = runPlaybook(...SERVER_ARGS);
    assert.ok(success, output);
    assert.match(output, /changed=0 .*failed=0/);
});

test('gives the user Docker, Node and a protected SSH', () => {
    runOnVm('docker info');
    assert.match(runOnVm('. ~/.nvm/nvm.sh && node --version'), /^v26\./);
    assert.equal(runOnVm('systemctl is-active fail2ban'), 'active');
});
