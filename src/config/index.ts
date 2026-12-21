import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Config, ConfigFile } from './config.interface.ts';

export const ROOT = join(import.meta.dirname, '../..');

let config: Config | undefined;

export function initConfig(): Config {
    config ??= readConfig();
    return config;
}

function readConfig(): Config {
    if (!existsSync(join(ROOT, 'group_vars/homelab/config.yaml'))) {
        throw new Error('There is no config.yaml yet. Run "npm run setup" and fill in your values first');
    }
    return toConfig(readAnsibleVariables());
}

function readAnsibleVariables(): ConfigFile {
    const message = '{{ {"ssh": ssh | default({}), "projects": projects | default({})} }}';
    const args = ['homelab', '-m', 'debug', '-a', JSON.stringify({ msg: message }), '-e', 'ansible_host=localhost'];
    const { stdout, stderr, error } = spawnSync('ansible', args, {
        cwd: ROOT,
        encoding: 'utf8',
        env: {
            ...process.env,
            ANSIBLE_BECOME_ASK_PASS: 'false',
            ANSIBLE_LOAD_CALLBACK_PLUGINS: 'true',
            ANSIBLE_STDOUT_CALLBACK: 'json',
        },
    });
    if (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            throw new Error('Ansible is not installed, see README.md');
        }
        throw error;
    }

    let result: { failed?: boolean; msg: unknown } | undefined;
    try {
        result = Object.values(JSON.parse(stdout).plays[0].tasks[0].hosts)[0] as typeof result;
    } catch {
        // Without a result, the reason is in stderr
    }
    if (!result || result.failed) {
        let message = result?.msg;
        if (!message) {
            message = stderr.slice(Math.max(stderr.indexOf('[ERROR]'), 0)).trim();
        }
        throw new Error(`Can't read config.yaml: ${message}`);
    }
    return result.msg as ConfigFile;
}

export function toConfig({ ssh, projects }: ConfigFile): Config {
    if (!ssh?.alias || !projects?.dir || !projects.repos?.length) {
        throw new Error('config.yaml needs "ssh.alias", "projects.dir" and "projects.repos"');
    }
    return {
        host: ssh.alias,
        projectsDir: projects.dir,
        repos: projects.repos.map(repo => ({ ...repo, env: toEnv(repo.env) })),
    };
}

function toEnv(env: Record<string, unknown> | null | undefined): Record<string, string> {
    const values = Object.entries(env ?? {}).map(([name, value]) => [name, String(value ?? '')] as const);
    return Object.fromEntries(values.filter(([, value]) => value));
}
