import { posix } from 'node:path';
import * as yaml from 'yaml';
import { isValidVariableName } from '@env-file';
import type {
    Dependency,
    DependencyEntry,
    InstallationTarget,
    ManifestFile,
    Project,
    ProjectState,
    ScriptName,
    SettingDefinition,
    SettingEntry,
    TargetEntry,
} from './manifest.interface.ts';

const DEFAULT_ENV_FILE = '.env';

export function describeProject(folder: string, state: ProjectState, content = '', gitConfig = ''): Project {
    const installed = state !== 'missing' && isInstalled(gitConfig);
    const project: Project = { ...readTarget(folder, folder, {}, installed), state, dependencies: [] };
    if (state !== 'ready') {
        return project;
    }

    try {
        const manifest = (yaml.parse(content) ?? {}) as ManifestFile;
        return {
            ...project,
            ...readTarget(folder, folder, manifest, installed),
            dependencies: readList(manifest.dependencies, 'dependencies').map(entry => readDependency(folder, entry, gitConfig)),
        };
    } catch (error) {
        return { ...project, state: 'invalid', error: (error as Error).message };
    }
}

export function hasScript(target: InstallationTarget, name: ScriptName): boolean {
    return Boolean(target.scripts[name] || target.scripts[`${name}_root`]);
}

export function hasAnyScript(project: Project, name: ScriptName): boolean {
    return [project, ...project.dependencies].some(target => hasScript(target, name));
}

export function getInstalledFlag(dependencyName?: string): string {
    return dependencyName ? `myhome.${dependencyName}.installed` : 'myhome.installed';
}

function isInstalled(gitConfig: string, dependencyName?: string): boolean {
    const flags = gitConfig.split('\n');
    const flag = getInstalledFlag(dependencyName);
    // Without "tracked", the project was downloaded before the flags existed, so it may be installed
    return flags.includes(`${flag} true`) || !(flags.includes(`${flag} false`) || flags.includes('myhome.tracked true'));
}

function readTarget(
    folder: string,
    name: string,
    { title, scripts, envFile, settings }: TargetEntry,
    installed: boolean,
): InstallationTarget {
    return {
        folder,
        title: title ?? name,
        scripts: scripts ?? {},
        envFile: checkPath(envFile ?? DEFAULT_ENV_FILE),
        settings: readList(settings, 'settings').map(readSetting),
        installed,
    };
}

function readDependency(folder: string, entry: DependencyEntry, gitConfig: string): Dependency {
    if (!entry?.name) {
        throw new Error('every dependency needs a "name"');
    }
    return { ...readTarget(folder, entry.name, entry, isInstalled(gitConfig, entry.name)), dependencyName: entry.name };
}

function readSetting({ env, label, required, secret }: SettingEntry): SettingDefinition {
    return {
        name: checkName(env),
        label: label ?? env,
        required: checkFlag(required, 'required'),
        secret: checkFlag(secret, 'secret'),
    };
}

function readList<T>(value: Array<T> | null | undefined, name: string): Array<T> {
    if (value !== undefined && value !== null && !Array.isArray(value)) {
        throw new Error(`"${name}" has to be a list`);
    }
    return value ?? [];
}

function checkName(name: string): string {
    if (!isValidVariableName(name)) {
        throw new Error(`"${name}" is not a valid variable name`);
    }
    return name;
}

function checkFlag(value: boolean | null | undefined, name: string): boolean {
    if (typeof (value ?? false) !== 'boolean') {
        throw new Error(`"${name}" has to be true or false, not "${value}"`);
    }
    return value ?? false;
}

function checkPath(path: string): string {
    const normalized = posix.normalize(String(path));
    if (!path || posix.isAbsolute(normalized) || normalized === '.' || normalized.split('/')[0] === '..') {
        throw new Error(`"${path}" has to be a file inside the project`);
    }
    return normalized;
}
