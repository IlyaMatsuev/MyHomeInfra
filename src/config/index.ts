import { spawnSync } from 'node:child_process';
import type { Config, ConfigFile } from './config.interface.ts';

export const CONFIG_PATH = process.env.MYHOME_CONFIG_PATH || 'group_vars/homelab/config.yaml';
export const CONFIG_EXAMPLE_PATH = 'group_vars/homelab/config.yaml.example';
export const CONFIG_ARGS = ['-e', `@${CONFIG_PATH}`];

let config: Config | undefined;

export function initConfig(): Config {
    config ??= toConfig(readAnsibleVariables());
    return config;
}

function readAnsibleVariables(): ConfigFile {
    const message = '{{ {"ssh": ssh | default({}), "dns": dns | default({}), "projects": projects | default({})} }}';
    const args = ['homelab', '-m', 'debug', '-a', JSON.stringify({ msg: message }), ...CONFIG_ARGS, '-e', 'ansible_host=localhost'];
    const { stdout, stderr, error } = spawnSync('ansible', args, {
        encoding: 'utf8',
        env: {
            ...process.env,
            ANSIBLE_BECOME_ASK_PASS: 'false',
            ANSIBLE_LOAD_CALLBACK_PLUGINS: 'true',
            ANSIBLE_STDOUT_CALLBACK: 'json',
        },
    });
    if (error) {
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
        throw new Error(`Can't read ${CONFIG_PATH}: ${message}`);
    }
    return result.msg as ConfigFile;
}

export function toConfig({ ssh, dns, projects }: ConfigFile): Config {
    if (!ssh?.alias || !projects?.dir || !projects.repos?.length) {
        throw new Error('config.yaml needs "ssh.alias", "projects.dir" and "projects.repos"');
    }
    return { sshHost: ssh.alias, ssh, domain: dns?.domain, projects: { dir: projects.dir, repos: projects.repos } };
}
