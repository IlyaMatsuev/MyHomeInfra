import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { ENTER, SPACE, startInTerminal } from './terminal/index.ts';
import type { Terminal } from './terminal/terminal.interface.ts';
import { VM_HOST, existsOnVm, readSudoPassword, runOnVm, runPlaybook, uploadDemoProject } from './vm/index.ts';

const SERVER_TIMEOUT = 15 * 60 * 1000;
const WRONG_PASSWORD = 'wrong-password';
const SECRET = 'demo-secret-token';
const YAML_SECRET = 'demo-yaml-secret';
const PROJECT_PATH = '~/projects/demo-project';
const INTERACTIVE_FILE = '~/demo-interactive';
const CUSTOM_FILE = '~/demo-custom';
const UNINSTALL_DISABLED = '- Uninstall (not installed)';
const SETTINGS = 'Demo project > Settings';
const BACKSPACE = '\u007F';
const YAML_EXAMPLE = readFileSync('e2e/samples/demo-project/configs/config.example.yaml', 'utf8').trim();
const INSTALLED_YAML = YAML_EXAMPLE.replace('username: ""', 'username: "homer"').replace('api_key:', `api_key: ${YAML_SECRET}`);

let sudoPassword: string;
let menu: Terminal;

before(() => {
    uploadDemoProject();
    sudoPassword = readSudoPassword();
    menu = startInTerminal(['npm', 'run', 'vm:menu']);
});

after(() => menu?.stop());

test('installs the homelab', async () => {
    await pick('MyHome', 'Install homelab');
    await answer(`Set up the server "${VM_HOST}"?`, 'y');
    await answer('sudo password', WRONG_PASSWORD);
    await menu.waitFor("The server didn't accept it, try again");
    await answer('sudo password', sudoPassword);

    await menu.waitFor('Services to install', SERVER_TIMEOUT);
    menu.send(ENTER);
    await answer('Name', 'Homer');
    await answer('Token', SECRET);
    await answer('Username', 'homer');
    await answer('API key', YAML_SECRET);
    await menu.waitFor('Favorite color?');
    menu.send(`blue${ENTER}`);
    await menu.waitFor('Demo project is installed');

    assert.equal(
        runOnVm(`cat ${PROJECT_PATH}/.env`),
        `# Who the demo greets\nDEMO_NAME=Homer\nDEMO_TOKEN=${SECRET}\nDEMO_MESSAGE="Welcome home"\nDEMO_COLOR=blue`,
    );
    assert.equal(runOnVm(`cat ${PROJECT_PATH}/configs/config.yaml`), INSTALLED_YAML);
    assert.equal(runOnVm(`cat ${PROJECT_PATH}/dependency/.env`), "# Not the same as in the project's .env\nDEMO_NAME=dependency");
    assert.equal(runOnVm(`cat ${INTERACTIVE_FILE}`), 'hello');
});

test('shows the settings without the secrets', async () => {
    await pick('MyHome', 'Services');
    await pick('Services', 'Demo project');
    await pick('Demo project', 'Settings');
    await menu.waitFor('Name: Homer');
    await menu.waitFor('Token: ****');
    await menu.waitFor('Message: Welcome home');
    await menu.waitFor('Username: homer');
    await menu.waitFor('API key: ****');
    await menu.waitFor('Port: 8080');
    await menu.waitFor('Log level: Everything');
    await menu.waitFor('Topics: news');
    await menu.waitFor('Dependency name: dependency');
    menu.send(`Back${ENTER}`);
    await pick('Demo project', 'Back');
    await pick('Services', 'Back');
});

test('changes only the picked settings in their files', async () => {
    const envFile = runOnVm(`cat ${PROJECT_PATH}/.env`);
    await pick('MyHome', 'Services');
    await pick('Services', 'Demo project');
    await pick('Demo project', 'Settings');

    await pick(SETTINGS, 'Title');
    await answer('Title', '2');
    await pick(SETTINGS, 'Port');
    await menu.waitFor('Port to listen on');
    await answer('Port', 'a');
    await menu.waitFor('This value has to be a number');
    menu.send(BACKSPACE.repeat('8080a'.length) + '9090' + ENTER);
    await pick(SETTINGS, 'Log level');
    await pick('Log level', 'Errors only');
    await pick(SETTINGS, 'Topics');
    await answer('Topics (separated by commas)', ', 123');
    await pick(SETTINGS, 'Dependency name');
    await answer('Dependency name', '-2');
    await menu.waitFor('Log level: Errors only');
    await menu.waitFor('Dependency name: dependency-2');
    menu.send(`Back${ENTER}`);
    await answer('The changes apply after a reinstall', 'n');
    await pick('Demo project', 'Back');
    await pick('Services', 'Back');

    assert.equal(
        runOnVm(`cat ${PROJECT_PATH}/configs/config.yaml`),
        INSTALLED_YAML.replace('"Demo"', '"Demo2"')
            .replace('8080', '9090')
            .replace('debug', 'error')
            .replace('- "news"', '- "news"\n      - "123"'),
    );
    assert.match(runOnVm(`cat ${PROJECT_PATH}/dependency/.env`), /\nDEMO_NAME=dependency-2$/);
    assert.equal(runOnVm(`cat ${PROJECT_PATH}/.env`), envFile);
});

test('shows only the errors of a failed installation', async () => {
    runOnVm(`touch ${PROJECT_PATH}/fail-install`);
    await pick('MyHome', 'Services');
    await pick('Services', 'Demo project');
    await pick('Demo project', 'Install');
    await menu.waitFor('demo-project failed to install:\r\nThe demo failure');
    await menu.waitFor('Demo project failed to install, see the error above');
    runOnVm(`rm ${PROJECT_PATH}/fail-install`);

    await pick('Demo project', 'Install');
    await menu.waitFor('Favorite color?');
    menu.send(`green${ENTER}`);
    await menu.waitFor('Demo project is installed');
    await pick('Demo project', 'Back');
    await pick('Services', 'Back');

    assert.doesNotMatch(menu.readOutput(), /TASK \[|PLAY RECAP/);
});

test('runs the custom scripts only when they are picked', async () => {
    const readFlags = () => runOnVm(`git -C ${PROJECT_PATH} config --get-regexp '^myhome\\.'`);
    const flags = readFlags();
    assert.ok(!existsOnVm(CUSTOM_FILE));

    await pick('MyHome', 'Services');
    await pick('Services', 'Demo project');
    await pick('Demo project', 'Save the greeting');
    await menu.waitFor('Saved with Node v26.');
    await menu.waitFor('Demo project: "Save the greeting" is done');
    assert.equal(runOnVm(`cat ${CUSTOM_FILE}`), 'hello from /home/tester/projects/demo-project');

    await pick('Demo project', 'Fail on purpose');
    await menu.waitFor('The custom failure');
    await menu.waitFor('Demo project: "Fail on purpose" failed, see the error above');
    assert.ok(existsOnVm('~/demo-user-file'), 'The project was rolled back');

    await pick('Demo project', 'Manage dependencies');
    await pick('Demo project > Dependencies', 'Demo dependency');
    await pick('Demo dependency', 'Greet the dependency');
    await menu.waitFor('hello, /home/tester/demo-dependency');
    await menu.waitFor('Demo dependency: "Greet the dependency" is done');
    await pick('Demo dependency', 'Back');
    await pick('Demo project > Dependencies', 'Back');
    await pick('Demo project', 'Back');
    await pick('Services', 'Back');
    assert.equal(readFlags(), flags);
});

test('uninstalls the dependency after its "after_uninstall" script failed', async () => {
    await pick('MyHome', 'Services');
    await pick('Services', 'Demo project');
    await pick('Demo project', 'Manage dependencies');
    await pick('Demo project > Dependencies', 'Demo dependency');

    runOnVm(`touch ${PROJECT_PATH}/fail-after-uninstall`);
    await pick('Demo dependency', 'Uninstall');
    await answer('Uninstall Demo dependency?', 'y');
    await menu.waitFor('Demo dependency: the "after_uninstall" script failed');

    runOnVm(`rm ${PROJECT_PATH}/fail-after-uninstall`);
    await pick('Demo dependency', 'Uninstall');
    await answer('Uninstall Demo dependency?', 'y');
    await menu.waitFor('Demo dependency is uninstalled');
    await menu.waitFor(UNINSTALL_DISABLED);
    await menu.waitFor('- Greet the dependency (not installed)');
    menu.send(`Back${ENTER}`);
    await pick('Demo project > Dependencies', 'Back');
    await pick('Demo project', 'Back');
    await pick('Services', 'Back');
});

test('uninstalls the homelab, but only what is still installed', async () => {
    await pick('MyHome', 'Uninstall homelab');
    await answer('Uninstall Demo project', 'y');
    await menu.waitFor('Project folders to DELETE');
    menu.send(ENTER);
    await pick('MyHome', 'Services');
    await pick('Services', 'Demo project');
    await menu.waitFor(UNINSTALL_DISABLED);
    await menu.waitFor('- Save the greeting (not installed)');
    menu.send(`Back${ENTER}`);
    await pick('Services', 'Back');

    assert.ok(!existsOnVm('/etc/demo-root-file'));
    assert.ok(!existsOnVm(INTERACTIVE_FILE), 'A dependency without an install script was not uninstalled');
    assert.equal(menu.readOutput().match(/Demo dependency is uninstalled/g)?.length, 1);
});

test('deletes the uninstalled project', async () => {
    await pick('MyHome', 'Uninstall homelab');
    await menu.waitFor('There are no installed services with an uninstall script');
    await menu.waitFor('Project folders to DELETE');
    menu.send(SPACE + ENTER);
    await answer(`Type "${VM_HOST}" to delete them`, VM_HOST);
    await menu.waitFor('Demo project is deleted');

    assert.ok(!existsOnVm(PROJECT_PATH));
});

test("can't uninstall what is only downloaded", async () => {
    const { success, output } = runPlaybook('service.yaml', '-e', 'service=demo-project', '-e', 'service_action=clone');
    assert.ok(success, output);

    await pick('MyHome', 'Services');
    await pick('Services', 'Demo project');
    await menu.waitFor(UNINSTALL_DISABLED);
    menu.send(`Manage dependencies${ENTER}`);
    await pick('Demo project > Dependencies', 'Demo dependency');
    await menu.waitFor(UNINSTALL_DISABLED);
    menu.send(`Back${ENTER}`);
    await pick('Demo project > Dependencies', 'Back');
    await pick('Demo project', 'Back');
    await pick('Services', 'Back');
});

test('exits without having shown any secret', async () => {
    await pick('MyHome', 'Exit');
    assert.equal(await menu.waitForExit(), 0);
    for (const secret of [SECRET, YAML_SECRET, WRONG_PASSWORD, sudoPassword]) {
        assert.ok(!menu.readOutput().includes(secret));
    }
});

async function pick(menuTitle: string, item: string): Promise<void> {
    await menu.waitFor(`? ${menuTitle}\r\n`);
    menu.send(item + ENTER);
}

async function answer(question: string, text: string): Promise<void> {
    await menu.waitFor(`? ${question}`);
    menu.send(text + ENTER);
}
