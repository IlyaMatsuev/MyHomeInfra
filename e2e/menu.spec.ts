import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ENTER, SPACE, startInTerminal } from './terminal/index.ts';
import type { Terminal } from './terminal/terminal.interface.ts';
import { VM_HOST, existsOnVm, readSudoPassword, runOnVm, uploadDemoProject } from './vm/index.ts';

const SERVER_TIMEOUT = 15 * 60 * 1000;
const WRONG_PASSWORD = 'wrong-password';
const SECRET = 'demo-secret-token';
const PROJECT_PATH = '~/projects/demo-project';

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
    await pick('Demo project', 'Back');
    await pick('Services', 'Back');

    assert.doesNotMatch(menu.readOutput(), /TASK \[|PLAY RECAP/);
});

test('uninstalls the homelab and deletes the project', async () => {
    await pick('MyHome', 'Uninstall homelab');
    await answer('Uninstall Demo project', 'y');
    await menu.waitFor('Project folders to DELETE');
    menu.send(SPACE + ENTER);
    await answer(`Type "${VM_HOST}" to delete them`, VM_HOST);
    await menu.waitFor('Demo project is deleted');

    assert.ok(!existsOnVm(PROJECT_PATH));
    assert.ok(!existsOnVm('/etc/demo-root-file'));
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
