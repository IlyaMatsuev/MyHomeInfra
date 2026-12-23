import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { confirm, input, number } from '@inquirer/prompts';
import { parse, stringify } from 'yaml';
import { printMessage } from '@common';
import { CONFIG_EXAMPLE_PATH, CONFIG_PATH, initConfig } from '@config';
import { getConnectionError, runInTerminal } from '@server';
import type { ConfigValues } from './setup.interface.ts';

// The commands the menu needs, which are also their names in brew
const REQUIRED_PACKAGES = ['ansible'];
const NAME = /^\w[\w.-]*$/;
const NAME_MESSAGE = 'Use only letters, digits, dots, hyphens and underscores';

export async function installPackages(): Promise<void> {
    let missing = findMissingPackages();
    if (!missing.length) {
        return;
    }

    const message = `Install the required packages with brew (${missing.join(', ')})?`;
    if (isInstalled('brew') && (await confirm({ message, default: true }))) {
        await runInTerminal('brew', ['install', ...missing]);
        missing = findMissingPackages();
    }
    if (missing.length) {
        const note = process.platform === 'win32' ? "\nAnsible doesn't run on Windows itself, use WSL for all of it" : '';
        throw new Error(
            `Install the required packages yourself (${missing.join(', ')}), see README.md. Then run "npm run menu" again${note}`,
        );
    }
}

export async function createConfig(): Promise<void> {
    if (existsSync(CONFIG_PATH)) {
        return;
    }

    const example = readFileSync(CONFIG_EXAMPLE_PATH, 'utf8');
    const { ssh } = parse(example);
    printMessage('There is no config yet, answer these questions to create it');

    const server_ip = await ask('Server IP address', text => Boolean(isIP(text)) || 'Enter an IP address, e.g. 192.168.0.10');
    const server_user = await ask('Server username (not root)', text =>
        text === 'root' ? "It can't be root" : NAME.test(text) || NAME_MESSAGE,
    );
    const alias = await ask('Name for the SSH connection', text => NAME.test(text) || NAME_MESSAGE, ssh.alias);
    const domain = await ask('Domain for access over the Internet (optional)', text => !text || NAME.test(text) || NAME_MESSAGE);
    const public_port = domain
        ? await number({ message: 'Public SSH port', default: ssh.public_port, min: 1, max: 65535, required: true })
        : undefined;

    const config = fillConfig(example, { server_ip, server_user, alias, domain: domain || undefined, public_port });
    writeFileSync(CONFIG_PATH, config, { flag: 'wx', mode: 0o600 });
    printMessage(`Saved to ${CONFIG_PATH}. The projects and the git user can be changed there`);
}

export function fillConfig(example: string, values: ConfigValues): string {
    let config = example;
    for (const [key, value] of Object.entries(values)) {
        if (value !== undefined) {
            // Only the value's line is replaced, since the "yaml" package moves the comments around
            config = config.replace(new RegExp(`^( +)#?${key}:.*$`, 'm'), (_, indent) => `${indent}${key}: ${stringify(value).trim()}`);
        }
    }
    return config;
}

export async function connectToServer(): Promise<boolean> {
    let error = getConnectionError();
    if (!error) {
        return true;
    }

    printMessage(error);
    const { sshHost, ssh, domain } = initConfig();
    if (!(await confirm({ message: `Set up SSH access to "${sshHost}" now?`, default: true }))) {
        return false;
    }
    if (!ssh.server_ip || !ssh.server_user) {
        throw new Error(`Set "ssh.server_ip" and "ssh.server_user" in ${CONFIG_PATH} first`);
    }

    const args = [sshHost, ssh.server_ip, ssh.server_user, String(ssh.public_port ?? '')];
    const env = { ...process.env, DOMAIN: domain ?? '', MYHOME_MENU: 'true' };
    if (!(await runInTerminal('bash', ['scripts/ssh/setup_client.sh', ...args], env))) {
        printMessage('The SSH setup failed, see the error above');
        return false;
    }

    error = getConnectionError();
    if (error) {
        printMessage(`${error}\nIf the key has a passphrase, run "ssh-add ~/.ssh/id_${sshHost}" and try again`);
    }
    return !error;
}

async function ask(message: string, validate: (text: string) => string | boolean, defaultValue?: string): Promise<string> {
    const answer = await input({ message, default: defaultValue, validate: text => validate(text.trim()) });
    return answer.trim();
}

function findMissingPackages(): Array<string> {
    return REQUIRED_PACKAGES.filter(name => !isInstalled(name));
}

function isInstalled(command: string): boolean {
    return spawnSync('sh', ['-c', `command -v ${command}`]).status === 0;
}
