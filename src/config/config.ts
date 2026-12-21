import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { Config, ConfigFile } from './config.interface.ts';

export const ROOT = join(import.meta.dirname, '../..');

let config: Config | undefined;

/** Reads config.yaml on the first call */
export function initConfig(): Config {
    config ??= readConfig();
    return config;
}

function readConfig(): Config {
    const path = join(ROOT, 'group_vars/homelab/config.yaml');
    if (!existsSync(path)) {
        throw new Error('There is no config.yaml yet. Run "npm run setup" and fill in your values first');
    }

    const file = parse(readFileSync(path, 'utf8')) as ConfigFile | null;
    const host = file?.ssh?.alias;
    const projectsDir = file?.projects?.dir;
    const repos = file?.projects?.repos;
    if (!host || !projectsDir || !repos?.length) {
        throw new Error('config.yaml needs "ssh.alias", "projects.dir" and "projects.repos"');
    }
    return { host, projectsDir, repos: repos.map(repo => ({ ...repo, env: resolveEnv(repo.env, file) })) };
}

/** Replaces references to other config values ("{{ dns.domain }}"). Drops the values that only Ansible can resolve. */
export function resolveEnv(env: Record<string, unknown> | undefined, values: object): Record<string, string> {
    const resolved: Record<string, string> = {};
    for (const [name, value] of Object.entries(env ?? {})) {
        const text = String(value ?? '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (reference, path) => findValue(values, path) ?? reference);
        if (text && !/\{[{%]/.test(text)) {
            resolved[name] = text;
        }
    }
    return resolved;
}

/** Returns undefined when there's no such value, and an empty string when it's left empty in the config. */
function findValue(values: object, path: string): string | undefined {
    const value = path.split('.').reduce<unknown>((parent, key) => (parent as Record<string, unknown> | undefined)?.[key], values);
    if (value === null) {
        return '';
    }
    return value === undefined || typeof value === 'object' ? undefined : String(value);
}
