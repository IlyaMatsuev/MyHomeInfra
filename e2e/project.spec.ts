import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { existsOnVm, runOnVm, runOnVmAsRoot, runPlaybook, uploadDemoProject } from './vm/index.ts';
import type { PlaybookResult } from './vm/vm.interface.ts';

const PROJECT = 'demo-project';
const PROJECT_PATH = `~/projects/${PROJECT}`;
const USER_FILE = '~/demo-user-file';
const ROOT_FILE = '/etc/demo-root-file';
const DEPENDENCY_FILE = '~/demo-dependency';

before(uploadDemoProject);

test('refuses unknown services and actions, and folders outside of the projects', () => {
    const parentFolder = JSON.stringify({ projects: { dir: '~/projects', repos: [{ folder: '..' }] } });
    for (const { success, output } of [
        runAction('unknown', 'install'),
        runAction(PROJECT, 'unknown'),
        runAction('..', 'delete', '-e', parentFolder),
    ]) {
        assert.ok(!success, output);
        assert.match(output, /Unknown service or action/);
    }
    assert.ok(existsOnVm('~/demo-project'));
});

test('clones the project', () => {
    assertSuccess(runAction(PROJECT, 'clone'));
    assert.ok(existsOnVm(`${PROJECT_PATH}/myhome.yaml`));
});

test('installs the dependency and the project', () => {
    assertSuccess(runAction(PROJECT, 'install', '-e', 'dependency=demo-dependency'));
    assert.ok(existsOnVm(DEPENDENCY_FILE));
    assert.ok(!existsOnVm(USER_FILE));

    assertSuccess(runAction(PROJECT, 'install'));
    assert.equal(runOnVm(`cat ${USER_FILE} ${ROOT_FILE}`), 'hello\nhello');
    assert.equal(runOnVm(`stat -c %U ${USER_FILE} ${ROOT_FILE}`), 'tester\nroot');
});

test('rolls back a failed installation', () => {
    runOnVm(`touch ${PROJECT_PATH}/fail-install`);
    const { success, output } = runAction(PROJECT, 'install');
    runOnVm(`rm ${PROJECT_PATH}/fail-install`);

    assert.ok(!success, output);
    assert.match(output, /demo-project failed to install:(\s|\\n)*The demo failure/);
    assert.ok(!existsOnVm(USER_FILE));
    assert.ok(!existsOnVm(ROOT_FILE));
});

test('uninstalls the project and keeps its folder', () => {
    assertSuccess(runAction(PROJECT, 'install'));
    assertSuccess(runAction(PROJECT, 'uninstall'));
    assert.ok(!existsOnVm(USER_FILE));
    assert.ok(!existsOnVm(ROOT_FILE));
    assert.ok(existsOnVm(`${PROJECT_PATH}/data`));

    assertSuccess(runAction(PROJECT, 'uninstall', '-e', 'dependency=demo-dependency'));
    assert.ok(!existsOnVm(DEPENDENCY_FILE));
});

test('deletes the project, but not the files on a mounted filesystem', () => {
    const mount = `${PROJECT_PATH}/mount`;
    runOnVm(`mkdir ${mount}`);
    runOnVmAsRoot(`mount -t tmpfs tmpfs ${mount}`);
    try {
        runOnVm(`touch ${mount}/file`);
        const { success, output } = runAction(PROJECT, 'delete');
        assert.ok(!success, output);
        assert.ok(existsOnVm(`${mount}/file`));
    } finally {
        runOnVmAsRoot(`umount ${mount}`);
    }

    assertSuccess(runAction(PROJECT, 'delete'));
    assert.ok(!existsOnVm(PROJECT_PATH));
});

function runAction(service: string, action: string, ...args: Array<string>): PlaybookResult {
    return runPlaybook('service.yaml', '-e', `service=${service}`, '-e', `service_action=${action}`, ...args);
}

function assertSuccess({ success, output }: PlaybookResult): void {
    assert.ok(success, output);
}
