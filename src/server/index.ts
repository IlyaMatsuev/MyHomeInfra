import { spawn, spawnSync } from 'node:child_process';
import { password } from '@inquirer/prompts';
import { ROOT, initConfig } from '../config/index.ts';
import { describeService } from '../manifest/index.ts';
import type { Service, ServiceState } from '../manifest/manifest.interface.ts';

let sudoPassword: string | undefined;

interface SshResult {
    status: number | null;
    stdout: string;
    stderr: string;
}

/** Runs a command on the server. The input goes through stdin, so secrets don't show up in the process list. */
function runSsh(command: string, input = ''): SshResult {
    const { host } = initConfig();
    const { status, stdout, stderr, error } = spawnSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', host, command], {
        input,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
    });
    if (error) {
        throw error;
    }
    if (status === 255) {
        throw new Error(`Can't connect to "${host}": ${stderr.trim()}`);
    }
    return { status, stdout, stderr };
}

/** Runs a command on the server and returns its output. Throws when the command fails. */
function readSsh(command: string, input?: string): string {
    const { status, stdout, stderr } = runSsh(command, input);
    if (status !== 0) {
        throw new Error(stderr.trim() || `The command on "${initConfig().host}" failed`);
    }
    return stdout;
}

export function quote(value: string): string {
    return `'${value.replaceAll("'", `'\\''`)}'`;
}

/** The projects folder isn't quoted, so "~" is expanded on the server, like the Ansible role does. */
function projectPath(folder: string): string {
    return `"$(echo ${initConfig().projectsDir})"/${quote(folder)}`;
}

/** Reads the state and the manifest of every project in one connection. */
export function readServices(): Array<Service> {
    const { repos, projectsDir } = initConfig();
    const lines = readSsh(
        `for folder in ${repos.map(({ folder }) => quote(folder)).join(' ')}; do
            path="$(echo ${projectsDir})/$folder"
            if [ ! -d "$path/.git" ]; then echo missing
            elif [ ! -f "$path/myhome.yaml" ]; then echo no-manifest
            else echo "ready $(base64 < "$path/myhome.yaml" | tr -d '\\n')"; fi
        done`,
    ).split('\n');

    return repos.map(({ folder }, i) => {
        const [state, content] = (lines[i] ?? '').split(' ');
        return describeService(folder, state as ServiceState, decode(content));
    });
}

export function readService(folder: string): Service {
    const service = readServices().find(candidate => candidate.folder === folder);
    if (!service) {
        throw new Error(`${folder} is not in config.yaml`);
    }
    return service;
}

/** Reads files of a project in one connection. Missing ones are null. */
export function readFiles(folder: string, files: Array<string>): Array<string | null> {
    if (!files.length) {
        return [];
    }
    const lines = readSsh(
        `cd ${projectPath(folder)} || exit 1
        for file in ${files.map(quote).join(' ')}; do
            if [ -e "$file" ]; then content=$(base64 < "$file") || exit 1; echo "file $(echo "$content" | tr -d '\\n')"
            else echo missing; fi
        done`,
    ).split('\n');

    return files.map((_, i) => (lines[i] === 'missing' ? null : decode(lines[i]?.split(' ')[1])));
}

/**
 * Saves a project's file. The content is first received in full, so a lost connection can't leave half of a file.
 * It's then written into the existing file, which keeps its owner, permissions and Docker mounts. New files are private.
 */
export function writeFile(folder: string, file: string, content: string): void {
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

function decode(base64 = ''): string {
    return Buffer.from(base64, 'base64').toString('utf8');
}

/** Asks for the sudo password once per session. It's empty for a server where sudo doesn't need one. */
export async function getSudoPassword(): Promise<string> {
    while (sudoPassword === undefined) {
        const answer = await password({ message: `sudo password on ${initConfig().host}`, mask: '*' });
        if (runSsh("sudo -k -S -p '' true", `${answer}\n`).status === 0) {
            sudoPassword = answer;
        } else {
            console.log("The server didn't accept it, try again");
        }
    }
    return sudoPassword;
}

/** Runs a playbook in this terminal. Returns true when it succeeded. */
export function runPlaybook(args: Array<string>, sudoPassword?: string): Promise<boolean> {
    const env: NodeJS.ProcessEnv = { ...process.env, ANSIBLE_BECOME_ASK_PASS: 'false' };
    if (sudoPassword) {
        // Ansible reads it from the env, so the password is never in the command line or on disk
        env.MYHOME_SUDO_PASSWORD = sudoPassword;
        args = [...args, '-e', JSON.stringify({ ansible_become_password: "{{ lookup('env', 'MYHOME_SUDO_PASSWORD') }}" })];
    }
    return runInTerminal('ansible-playbook', args, env);
}

/** Runs a project's script with a terminal, so it can ask for input. Ansible can't do that. */
export function runInteractive(folder: string, script: string): Promise<boolean> {
    const command = `cd ${projectPath(folder)} && . ~/.nvm/nvm.sh && { ${script}\n}`;
    return runInTerminal('ssh', ['-t', '-o', 'ConnectTimeout=10', initConfig().host, `bash -c ${quote(command)}`]);
}

async function runInTerminal(command: string, args: Array<string>, env = process.env): Promise<boolean> {
    // Ctrl+C stops the command, not the menu
    const ignoreSignal = () => {};
    process.on('SIGINT', ignoreSignal);
    try {
        return await new Promise((resolve, reject) => {
            const child = spawn(command, args, { cwd: ROOT, env, stdio: 'inherit' });
            child.on('close', code => resolve(code === 0));
            child.on('error', (error: NodeJS.ErrnoException) =>
                reject(error.code === 'ENOENT' ? new Error(`${command} is not installed, see the README`) : error),
            );
        });
    } finally {
        process.off('SIGINT', ignoreSignal);
    }
}
