import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ENTER, SPACE, startInTerminal } from './terminal/index.ts';
import type { Terminal } from './terminal/terminal.interface.ts';
import { VM_HOST, existsOnVm, readSudoPassword, runOnVm, runPlaybook, uploadDemoProject } from './vm/index.ts';

const SERVER_TIMEOUT = 15 * 60 * 1000;
const WRONG_PASSWORD = 'wrong-password';
const SECRET = 'demo-secret-token';
const PROJECT_PATH = '~/projects/demo-project';
const INTERACTIVE_FILE = '~/demo-interactive';
const UNINSTALL_DISABLED = '- Uninstall (not installed)';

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
    await menu.waitFor('Favorite color?');
    menu.send(`blue${ENTER}`);
    await menu.waitFor('Demo project is installed');

    assert.equal(
        runOnVm(`cat ${PROJECT_PATH}/.env`),
        `# Who the demo greets\nDEMO_NAME=Homer\nDEMO_TOKEN=${SECRET}\nDEMO_MESSAGE="Welcome home"\nDEMO_COLOR=blue`,
    );
    assert.ok(existsOnVm(INTERACTIVE_FILE));
});

test('shows the settings without the secret', async () => {
    await pick('MyHome', 'Services');
    await pick('Services', 'Demo project');
    await pick('Demo project', 'Settings');
    await menu.waitFor('Name: Homer');
    await menu.waitFor('Token: ****');
    await menu.waitFor('Message: Welcome home');
    menu.send(`Back${ENTER}`);
    await pick('Demo project', 'Back');
    await pick('Services', 'Back');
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
    for (const secret of [SECRET, WRONG_PASSWORD, sudoPassword]) {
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
