import { posix } from 'node:path';
import { parse } from 'yaml';
import { isVariableName } from '../settings/env-file.ts';
import type {
    ConfigFileEntry,
    Dependency,
    ManifestFile,
    ScriptName,
    Service,
    ServiceState,
    SettingsFileDefinition,
    Target,
} from './manifest.interface.ts';

type Menu = NonNullable<ManifestFile['menu']>;

/** Describes a project from its state on the server and the content of its myhome.yaml. */
export function describeService(folder: string, state: ServiceState, content = ''): Service {
    const service: Service = { folder, state, title: folder, scripts: {}, files: [], dependencies: [] };
    if (state !== 'ready') {
        return service;
    }

    try {
        const { scripts, menu } = (parse(content) ?? {}) as ManifestFile;
        return {
            ...service,
            title: menu?.title ?? folder,
            scripts: scripts ?? {},
            files: readSettings(menu?.settings),
            dependencies: readList(menu?.dependencies, 'dependencies').map(entry => readDependency(folder, entry)),
        };
    } catch (error) {
        return { ...service, state: 'invalid', error: (error as Error).message };
    }
}

export function hasScript(target: Target, name: ScriptName): boolean {
    return Boolean(target.scripts[name] || target.scripts[`${name}_root`]);
}

/** True when the service or one of its dependencies has the script. */
export function canRun(service: Service, name: ScriptName): boolean {
    return [service, ...service.dependencies].some(target => hasScript(target, name));
}

/** True when the service and all its dependencies have the script. */
export function canRunFully(service: Service, name: ScriptName): boolean {
    return [service, ...service.dependencies].every(target => hasScript(target, name));
}

/** "menu.settings" are variables of the project's .env */
function readSettings(settings: Menu['settings']): Array<SettingsFileDefinition> {
    const variables = readList(settings, 'settings').map(({ env, label, required, secret }) => ({
        name: checkName(env),
        label: label ?? env,
        required: checkFlag(required, 'required'),
        secret: checkFlag(secret, 'secret'),
    }));
    return variables.length ? [{ file: '.env', example: '.env.example', variables, required: [], secret: [] }] : [];
}

function readDependency(folder: string, entry: NonNullable<Menu['dependencies']>[number]): Dependency {
    if (!entry?.name) {
        throw new Error('every dependency needs a "name"');
    }
    return {
        folder,
        dependency: entry.name,
        title: entry.title ?? entry.name,
        scripts: entry.scripts ?? {},
        files: readList(entry.configs, 'configs').map(readConfigFile),
    };
}

function readConfigFile({ file, example, required, secret }: ConfigFileEntry): SettingsFileDefinition {
    return {
        file: checkPath(file),
        example: example && checkPath(example),
        required: readList(required, 'required').map(checkName),
        secret: readList(secret, 'secret').map(checkName),
    };
}

function readList<T>(value: Array<T> | null | undefined, name: string): Array<T> {
    if (value !== undefined && value !== null && !Array.isArray(value)) {
        throw new Error(`"${name}" has to be a list`);
    }
    return value ?? [];
}

function checkName(name: string): string {
    if (!isVariableName(name)) {
        throw new Error(`"${name}" is not a valid variable name`);
    }
    return name;
}

/** "yes" is a text in YAML 1.2. It's an error, so that a secret is never shown because of it. */
function checkFlag(value: boolean | null | undefined, name: string): boolean {
    if (typeof (value ?? false) !== 'boolean') {
        throw new Error(`"${name}" has to be true or false, not "${value}"`);
    }
    return value ?? false;
}

/** The paths come from the project, they can't lead out of its folder. */
function checkPath(path: string): string {
    const normalized = posix.normalize(String(path ?? ''));
    if (!path || posix.isAbsolute(normalized) || normalized === '.' || normalized.split('/')[0] === '..') {
        throw new Error(`"${path}" has to be a file inside the project`);
    }
    return normalized;
}
