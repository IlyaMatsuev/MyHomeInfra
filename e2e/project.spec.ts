import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { existsOnVm, runOnVm, runOnVmAsRoot, runPlaybook, uploadDemoProject } from './vm/index.ts';
import type { PlaybookResult } from './vm/vm.interface.ts';

const PROJECT = 'demo-project';
const PROJECT_PATH = `~/projects/${PROJECT}`;
const USER_FILE = '~/demo-user-file';
const ROOT_FILE = '/etc/demo-root-file';
const DEPENDENCY_FILE = '~/demo-dependency';
const DEPENDENCY_FLAG = 'demo-dependency.installed';
const SETTINGS_FILES = [
    ['.env', '.env.example'],
    ['configs/config.yaml', 'configs/config.example.yaml'],
    ['dependency/.env', 'dependency/.env.example'],
];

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
    assert.equal(readFlag('tracked'), 'true');
});

test('installs the dependency and the project', () => {
    assertSuccess(runAction(PROJECT, 'install', '-e', 'dependency=demo-dependency'));
    assert.ok(existsOnVm(DEPENDENCY_FILE));
    assert.ok(!existsOnVm(USER_FILE));
    assert.equal(readFlag(DEPENDENCY_FLAG), 'true');
    assert.equal(readFlag('installed'), '');

    assertSuccess(runAction(PROJECT, 'install'));
    assert.equal(runOnVm(`cat ${USER_FILE} ${ROOT_FILE}`), 'hello\nhello');
    assert.equal(runOnVm(`stat -c %U ${USER_FILE} ${ROOT_FILE}`), 'tester\nroot');
    assert.equal(readFlag('installed'), 'true');
});

test('rolls back a failed installation', () => {
    runOnVm(`touch ${PROJECT_PATH}/fail-install`);
    const { success, output } = runAction(PROJECT, 'install');
    runOnVm(`rm ${PROJECT_PATH}/fail-install`);

    assert.ok(!success, output);
    assert.match(output, /demo-project failed to install:(\s|\\n)*The demo failure/);
    assert.ok(!existsOnVm(USER_FILE));
    assert.ok(!existsOnVm(ROOT_FILE));
    assert.equal(readFlag('installed'), 'false');
});

test('can still be uninstalled after a failed rollback', () => {
    runOnVm(`touch ${PROJECT_PATH}/fail-install ${PROJECT_PATH}/fail-uninstall`);
    const { success, output } = runAction(PROJECT, 'install');
    runOnVm(`rm ${PROJECT_PATH}/fail-install ${PROJECT_PATH}/fail-uninstall`);

    assert.ok(!success, output);
    assert.equal(readFlag('installed'), 'true');
});

test('uninstalls the project and keeps its folder', () => {
    assertSuccess(runAction(PROJECT, 'install'));
    assertSuccess(runAction(PROJECT, 'uninstall'));
    assert.ok(!existsOnVm(USER_FILE));
    assert.ok(!existsOnVm(ROOT_FILE));
    assert.ok(existsOnVm(`${PROJECT_PATH}/data`));
    assert.equal(readFlag('installed'), 'false');
    assert.equal(readFlag(DEPENDENCY_FLAG), 'true');

    assertSuccess(runAction(PROJECT, 'uninstall', '-e', 'dependency=demo-dependency'));
    assert.ok(!existsOnVm(DEPENDENCY_FILE));
    assert.equal(readFlag(DEPENDENCY_FLAG), 'false');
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

test('installs all projects with the server setup', () => {
    assertSuccess(runPlaybook('site.yaml', '--tags', 'projects'));
    assert.ok(existsOnVm(USER_FILE));
    assert.deepEqual(['tracked', DEPENDENCY_FLAG, 'installed'].map(readFlag), ['true', 'true', 'true']);
});

test('creates only the missing settings files from their examples', () => {
    for (const [file, example] of SETTINGS_FILES) {
        assert.equal(runOnVm(`cd ${PROJECT_PATH} && stat -c %a ${file} && cmp ${file} ${example}`), '600');
    }

    runOnVm(`cd ${PROJECT_PATH} && rm .env && echo 'changed: true' > configs/config.yaml`);
    assertSuccess(runPlaybook('site.yaml', '--tags', 'projects'));
    assert.ok(existsOnVm(`${PROJECT_PATH}/.env`));
    assert.equal(runOnVm(`cat ${PROJECT_PATH}/configs/config.yaml`), 'changed: true');
});

function runAction(service: string, action: string, ...args: Array<string>): PlaybookResult {
    return runPlaybook('service.yaml', '-e', `service=${service}`, '-e', `service_action=${action}`, ...args);
}

function readFlag(name: string): string {
    return runOnVm(`git -C ${PROJECT_PATH} config myhome.${name} || true`);
}

function assertSuccess({ success, output }: PlaybookResult): void {
    assert.ok(success, output);
}
