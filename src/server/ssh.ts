import { spawnSync } from 'node:child_process';
import { initConfig } from '../config/config.ts';

interface SshResult {
    status: number | null;
    stdout: string;
    stderr: string;
}

/** Runs a command on the server. The input goes through stdin, so secrets don't show up in the process list. */
export function runSsh(command: string, input = ''): SshResult {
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
export function readSsh(command: string, input?: string): string {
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
export function projectPath(folder: string): string {
    return `"$(echo ${initConfig().projectsDir})"/${quote(folder)}`;
}
