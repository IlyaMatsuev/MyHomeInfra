import { posix } from 'node:path';
import { parse } from 'yaml';
import { isEnvName } from './env.js';

const list = (value, name) => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`"${name}" has to be a list`);
  return value;
};

function envName(name) {
  if (!isEnvName(name)) throw new Error(`"${name}" is not a valid variable name`);
  return name;
}

/** The paths come from the project, they can't lead out of its folder. */
function projectPath(path) {
  const normalized = posix.normalize(String(path ?? ''));
  if (!path || posix.isAbsolute(normalized) || normalized === '.' || normalized.split('/')[0] === '..') {
    throw new Error(`"${path}" has to be a file inside the project`);
  }
  return normalized;
}

/** menu.settings: the listed variables of the project's .env */
function settingsFiles(settings) {
  if (!settings.length) return [];
  const variables = settings.map(({ env, label, required, secret }) => ({
    name: envName(env),
    label: label ?? env,
    required: required === true,
    secret: secret === true
  }));
  return [{ file: '.env', example: '.env.example', variables }];
}

/** A dependency's configs: all variables of the given files */
const configFiles = configs =>
  configs.map(({ file, example, required, secret }) => ({
    file: projectPath(file),
    example: example && projectPath(example),
    required: list(required, 'required').map(envName),
    secret: list(secret, 'secret').map(envName)
  }));

/**
 * Describes a service for the menus from its line in the server's report (see server.js).
 * States: "missing" (not cloned), "no-manifest", "invalid" (broken myhome.yaml), "ready".
 */
export function describeService(folder, state, content = '') {
  const service = { folder, state, title: folder, scripts: {}, files: [], dependencies: [] };
  if (state !== 'ready') return service;

  try {
    const { scripts, menu } = parse(content) ?? {};
    const dependencies = list(menu?.dependencies, 'dependencies').map(dependency => {
      if (!dependency?.name) throw new Error('every dependency needs a "name"');
      return {
        folder,
        name: dependency.name,
        title: dependency.title ?? dependency.name,
        scripts: dependency.scripts ?? {},
        files: configFiles(list(dependency.configs, 'configs'))
      };
    });
    return {
      ...service,
      title: menu?.title ?? folder,
      scripts: scripts ?? {},
      files: settingsFiles(list(menu?.settings, 'settings')),
      dependencies
    };
  } catch (error) {
    return { ...service, state: 'invalid', error: error.message };
  }
}

/** "target" is a service or a dependency */
export const has = (target, script) => Boolean(target.scripts[script] || target.scripts[`${script}_root`]);

export const canInstall = service => has(service, 'install') || service.dependencies.some(d => has(d, 'install'));

export const canUninstall = service => has(service, 'uninstall') || service.dependencies.some(d => has(d, 'uninstall'));
