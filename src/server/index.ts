import { spawn, spawnSync } from 'node:child_process';
import { password } from '@inquirer/prompts';
import { printMessage } from '@common';
import { CONFIG_ARGS, initConfig } from '@config';
import { describeProject, getInstalledFlag } from '@manifest';
import type { InstallationTarget, Project } from '@manifest/manifest.interface';
import { PLAYBOOK_OUTPUT_ENV } from '@server/constants';

const SSH_OPTIONS = [
    ...['-o', 'BatchMode=yes'],
    ...['-o', 'ConnectTimeout=10'],
    ...['-o', 'ControlMaster=auto'],
    ...['-o', 'ControlPath=~/.ssh/myhome-%C'],
    ...['-o', 'ControlPersist=60'],
    ...['-o', 'ServerAliveInterval=5'],
];

let sudoPassword: string | undefined;

interface SshResult {
    status: number | null;
    stdout: string;
    stderr: string;
}

function runSsh(command: string, input = ''): SshResult {
    const { sshHost } = initConfig();
    const { status, stdout, stderr, error } = spawnSync('ssh', [...SSH_OPTIONS, sshHost, command], {
        input,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
    });
    if (error) {
        throw error;
    }
    if (status === 255) {
        throw new Error(`Can't connect to "${sshHost}": ${stderr.trim()}`);
    }
    return { status, stdout, stderr };
}

export function getConnectionError(): string | undefined {
    try {
        runSsh('true');
        return undefined;
    } catch (error) {
        return (error as Error).message;
    }
}

function readSsh(command: string, input?: string): string {
    const { status, stdout, stderr } = runSsh(command, input);
    if (status !== 0) {
        throw new Error(stderr.trim() || `The command on "${initConfig().sshHost}" failed`);
    }
    return stdout;
}

function quote(value: string): string {
    return `'${value.replaceAll("'", `'\\''`)}'`;
}

function projectPath(folder: string): string {
    return `"$(echo ${initConfig().projects.dir})"/${quote(folder)}`;
}

function exists(path: string): boolean {
    const { status, stderr } = runSsh(`test -e ${path}`);
    if (status !== 0 && status !== 1) {
        throw new Error(stderr.trim() || `Can't check ${path}`);
    }
    return status === 0;
}

export function readFile(folder: string, file: string): string | null {
    const path = `${projectPath(folder)}/${quote(file)}`;
    return exists(path) ? readSsh(`cat ${path}`) : null;
}

export function writeFile(folder: string, file: string, content: string): void {
    // The content is first received in full, so a lost connection can't leave half of a file.
    // It's written into the existing file to keep its owner, permissions and Docker mounts
    readSsh(
        `umask 077
        cd ${projectPath(folder)} && mkdir -p "$(dirname ${quote(file)})" && tmp=$(mktemp) || exit 1
        trap 'rm -f "$tmp"' EXIT
        cat > "$tmp"
        [ "$(wc -c < "$tmp")" -eq ${Buffer.byteLength(content)} ] || { echo "The file was not received in full" >&2; exit 1; }
        cat "$tmp" > ${quote(file)}`,
        content,
    );
}

export function readProject(folder: string): Project {
    if (!exists(`${projectPath(folder)}/.git`)) {
        return describeProject(folder, 'missing');
    }
    const manifest = readFile(folder, 'myhome.yaml');
    if (manifest === null) {
        return describeProject(folder, 'no-manifest');
    }
    const gitConfig = readSsh(`git -C ${projectPath(folder)} config --get-regexp '^myhome\\.' || [ $? -eq 1 ]`);
    return describeProject(folder, 'ready', manifest, gitConfig);
}

export function markInstalled({ folder, dependencyName }: InstallationTarget): void {
    readSsh(`git -C ${projectPath(folder)} config ${quote(getInstalledFlag(dependencyName))} true`);
}

export function readProjects(): Array<Project> {
    return initConfig().projects.repos.map(({ folder }) => readProject(folder));
}

export async function getSudoPassword(): Promise<string> {
    while (sudoPassword === undefined) {
        const answer = await password({ message: `sudo password on ${initConfig().sshHost}`, mask: '*' });
        if (runSsh("sudo -k -S -p '' true", `${answer}\n`).status === 0) {
            sudoPassword = answer;
        } else {
            printMessage("The server didn't accept it, try again");
        }
    }
    return sudoPassword;
}

export function runPlaybook(args: Array<string>, sudoPassword?: string): Promise<boolean> {
    const env: NodeJS.ProcessEnv = { ...process.env, ...PLAYBOOK_OUTPUT_ENV, ANSIBLE_BECOME_ASK_PASS: 'false' };
    if (sudoPassword) {
        env.MYHOME_SUDO_PASSWORD = sudoPassword;
        args = [...args, '-e', JSON.stringify({ ansible_become_password: "{{ lookup('env', 'MYHOME_SUDO_PASSWORD') }}" })];
    }
    return runInTerminal('ansible-playbook', [...CONFIG_ARGS, ...args], env);
}

export async function runInteractive(folder: string, script: string): Promise<boolean> {
    const envFile = quote(uploadEnv(folder));
    const loadEnv = `env=$(cat ${envFile}) && rm -f ${envFile} && eval "$env"`;
    const command = `${loadEnv} && cd ${projectPath(folder)} && . ~/.nvm/nvm.sh && { ${script}\n}`;
    return runInTerminal('ssh', ['-t', '-o', 'ConnectTimeout=10', initConfig().sshHost, `bash -c ${quote(command)}`]);
}

// The values can be secrets, and the arguments of a command are visible to every user of both machines
function uploadEnv(folder: string): string {
    const env = initConfig().projects.repos.find(repo => repo.folder === folder)?.env ?? {};
    const variables = Object.entries(env).map(([name, value]) => `export ${name}=${quote(String(value ?? ''))}\n`);
    return readSsh('file=$(mktemp) && cat > "$file" && echo "$file"', variables.join('')).trim();
}

export async function runInTerminal(command: string, args: Array<string>, env = process.env): Promise<boolean> {
    // Ctrl+C stops the command, not the menu
    const ignoreSignal = () => {};
    process.on('SIGINT', ignoreSignal);
    try {
        return await new Promise((resolve, reject) => {
            const child = spawn(command, args, { env, stdio: 'inherit' });
            child.on('close', code => resolve(code === 0));
            child.on('error', (error: NodeJS.ErrnoException) =>
                reject(error.code === 'ENOENT' ? new Error(`${command} is not installed, see the README`) : error),
            );
        });
    } finally {
        process.off('SIGINT', ignoreSignal);
    }
}
