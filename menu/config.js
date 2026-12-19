import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** { host, projectsDir, repos }, set by loadConfig() */
export let config;

export function loadConfig() {
  const path = join(ROOT, 'group_vars/homelab/config.yaml');
  if (!existsSync(path)) {
    throw new Error('There is no config.yaml yet. Run "npm run setup" and fill in your values first');
  }

  const values = parse(readFileSync(path, 'utf8'));
  if (!values?.ssh?.alias || !values.projects?.dir || !values.projects.repos?.length) {
    throw new Error('config.yaml needs "ssh.alias", "projects.dir" and "projects.repos"');
  }
  config = {
    host: values.ssh.alias,
    projectsDir: values.projects.dir,
    repos: values.projects.repos.map(repo => ({ ...repo, env: resolveEnv(repo.env, values) }))
  };
}

/** Replaces references to other config values ("{{ dns.domain }}"). Drops the ones only Ansible can resolve. */
export function resolveEnv(env, values) {
  const resolved = {};
  for (const [name, value] of Object.entries(env ?? {})) {
    const text = String(value ?? '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (reference, path) => {
      const found = path.split('.').reduce((parent, key) => parent?.[key], values);
      return found === undefined || typeof found === 'object' ? (found === null ? '' : reference) : found;
    });
    if (text && !/\{[{%]/.test(text)) resolved[name] = text;
  }
  return resolved;
}
