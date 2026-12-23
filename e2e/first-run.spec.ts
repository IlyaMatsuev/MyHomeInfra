import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { parse } from 'yaml';
import { ENTER, startInTerminal } from './terminal/index.ts';
import type { Terminal } from './terminal/terminal.interface.ts';

// A new machine: an empty home folder without Ansible. "brew" and "ssh" are fake, so nothing is installed and no server is needed
const CTRL_C = '\u0003';
const ansible = execFileSync('sh', ['-c', 'command -v ansible'], { encoding: 'utf8' }).trim();

let home: string;
let menu: Terminal;

beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'myhome-first-run-'));
    mkdirSync(join(home, 'bin'));
    addCommand('ssh', '[ -e "$HOME/key-copied" ] || { echo "Permission denied (publickey)" >&2; exit 255; }');
    addCommand('ssh-copy-id', 'echo "$@" > "$HOME/key-copied"');
});

afterEach(() => {
    menu.stop();
    rmSync(home, { recursive: true });
});

test('sets up a new machine from the menu', async () => {
    addCommand('brew', `echo "$@" > "$HOME/brew-arguments"; ln -s "${ansible}" "$HOME/bin/ansible"`);
    startMenu();

    await answer('Install the required packages with brew (ansible)?', 'y');
    await answer('Server IP address', '192.168.0');
    await menu.waitFor('Enter an IP address');
    menu.send(`.10${ENTER}`);
    await answer('Server username', 'root');
    await menu.waitFor("can't be root");
    menu.send(`${'\u007F'.repeat(4)}tester${ENTER}`);
    await answer('Name for the SSH connection', '');
    await answer('Domain', 'lab.example.org');
    await answer('Public SSH port', '2222');
    await menu.waitFor('? MyHome\r\n');

    assert.equal(readHomeFile('brew-arguments'), 'install ansible\n');
    const config = parse(readHomeFile('config.yaml'));
    assert.deepEqual(config.ssh, { alias: 'home', server_ip: '192.168.0.10', server_user: 'tester', public_port: 2222 });
    assert.equal(config.dns.domain, 'lab.example.org');

    menu.send(`Install homelab${ENTER}`);
    await answer('Set up the server "home"?', 'y');
    await menu.waitFor('Permission denied (publickey)');
    await answer('Set up SSH access to "home" now?', 'y');
    await menu.waitFor('Enter passphrase');
    menu.send(ENTER);
    await menu.waitFor('Enter same passphrase again');
    menu.send(ENTER);
    await menu.waitFor('? sudo password on home');

    assert.match(readHomeFile('key-copied'), /id_home\.pub tester@192\.168\.0\.10\n$/);
    assert.match(readHomeFile('.ssh/config'), /Host home\n {2}HostName 192\.168\.0\.10\n {2}User tester\n/);
    assert.match(readHomeFile('.ssh/config'), /Host home-pub\n {2}HostName lab\.example\.org\n {2}Port 2222\n/);
});

test('explains what to install without brew', async () => {
    startMenu();
    await menu.waitFor('Install the required packages yourself (ansible), see README.md. Then run "npm run menu" again');
    assert.equal(await menu.waitForExit(), 1);
});

test('explains what to install when brew is declined', async () => {
    addCommand('brew', 'touch "$HOME/brew-arguments"');
    startMenu();
    await answer('Install the required packages with brew (ansible)?', 'n');
    await menu.waitFor('Then run "npm run menu" again');
    assert.equal(await menu.waitForExit(), 1);
    assert.ok(!existsSync(join(home, 'brew-arguments')));
});

test('leaves no config behind when the questions are cancelled', async () => {
    addCommand('ansible', `exec "${ansible}" "$@"`);
    startMenu();
    await answer('Server IP address', '192.168.0.10');
    await menu.waitFor('? Server username');
    menu.send(CTRL_C);
    await menu.waitFor('Cancelled');
    await menu.waitForExit();
    assert.ok(!existsSync(join(home, 'config.yaml')));
});

function startMenu(): void {
    const path = [join(home, 'bin'), dirname(process.execPath), '/usr/bin', '/bin'].join(':');
    const variables = [`HOME=${home}`, `PATH=${path}`, `MYHOME_CONFIG_PATH=${join(home, 'config.yaml')}`, 'NO_UPDATE_NOTIFIER=1'];
    menu = startInTerminal(['env', ...variables, 'npm', 'run', 'menu']);
}

function addCommand(name: string, script: string): void {
    const path = join(home, 'bin', name);
    writeFileSync(path, `#!/bin/bash\n${script}\n`);
    chmodSync(path, 0o755);
}

function readHomeFile(path: string): string {
    return readFileSync(join(home, path), 'utf8');
}

async function answer(question: string, text: string): Promise<void> {
    await menu.waitFor(`? ${question}`);
    menu.send(text + ENTER);
}
