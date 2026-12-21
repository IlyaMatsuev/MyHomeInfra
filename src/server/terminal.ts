import { spawn } from 'node:child_process';
import { initConfig, ROOT } from '../config/config.ts';
import { projectPath, quote } from './ssh.ts';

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
