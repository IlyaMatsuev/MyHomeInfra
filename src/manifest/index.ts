import { posix } from 'node:path';
import * as yaml from 'yaml';
import { isValidVariableName } from '@env-file';
import { isValidPath, isYamlFile } from '@yaml-file';
import type {
    CustomScript,
    CustomScriptEntry,
    Dependency,
    DependencyEntry,
    InstallationTarget,
    ManifestFile,
    OptionEntry,
    Project,
    ProjectState,
    ScriptName,
    SettingDefinition,
    SettingEntry,
    SettingOption,
    SettingsEntry,
    TargetEntry,
} from './manifest.interface.ts';

const DEFAULT_FILES = ['.env'];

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

// A target without install and uninstall scripts is never marked as installed
export function canRunCustomScripts(target: InstallationTarget): boolean {
    return target.installed || !(hasScript(target, 'install') || hasScript(target, 'uninstall'));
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

function readTarget(folder: string, name: string, { title, scripts, settings }: TargetEntry, installed: boolean): InstallationTarget {
    return {
        folder,
        title: title ?? name,
        scripts: { ...scripts, custom: readList(scripts?.custom, 'scripts.custom').map(readCustomScript) },
        ...readSettings(settings),
        installed,
    };
}

function readDependency(folder: string, entry: DependencyEntry, gitConfig: string): Dependency {
    if (!entry?.name) {
        throw new Error('every dependency needs a "name"');
    }
    return { ...readTarget(folder, entry.name, entry, isInstalled(gitConfig, entry.name)), dependencyName: entry.name };
}

function readCustomScript(entry: CustomScriptEntry): CustomScript {
    const { description, run } = entry ?? {};
    if (!isText(description) || !isText(run)) {
        throw new Error(`every custom script needs a "description" and a "run" command: ${description || run || 'both are missing'}`);
    }
    return { description, run };
}

function isText(value: unknown): value is string {
    return typeof value === 'string' && Boolean(value.trim());
}

function readSettings(entry?: SettingsEntry | null): Pick<InstallationTarget, 'files' | 'settings'> {
    if (!entry) {
        return { files: [], settings: [] };
    }
    if (typeof entry !== 'object' || Array.isArray(entry)) {
        throw new Error('"settings" has to be an object with "files" and "vars"');
    }
    const files = readList(entry.files, 'settings.files').map(checkPath);
    if (!files.length) {
        files.push(...DEFAULT_FILES);
    }
    return { files, settings: readList(entry.vars, 'settings.vars').map(setting => readSetting(setting, files)) };
}

function readSetting(entry: SettingEntry, files: Array<string>): SettingDefinition {
    const { env, yaml: path, label, file, list, required, secret } = entry;
    if (Boolean(env) === Boolean(path)) {
        throw new Error(`every setting needs either "env" or "yaml": ${label ?? env ?? 'no label'}`);
    }
    const name = env ? checkName(env) : checkYamlPath(path);
    return {
        name,
        label: label ?? name,
        file: findFile(name, files, Boolean(path), file),
        list: checkFlag(list, 'list'),
        required: checkFlag(required, 'required'),
        secret: checkFlag(secret, 'secret'),
        options: readOptions(name, entry),
    };
}

function readOptions(name: string, { options, list, required, secret }: SettingEntry): Array<SettingOption> {
    const result = readList(options, 'options').map(option => readOption(name, option));
    if (result.length && (list || secret)) {
        throw new Error(`"${name}" can't have "options" together with "list" or "secret"`);
    }
    if (required && result.some(({ value }) => !value)) {
        throw new Error(`"${name}" is required, so its options can't be empty`);
    }
    return result;
}

function readOption(name: string, option: OptionEntry | null): SettingOption {
    const value = option?.value;
    if (!['string', 'number', 'boolean'].includes(typeof value)) {
        throw new Error(`every option of "${name}" needs a "value"`);
    }
    return { label: String(option?.label ?? value), value: String(value) };
}

function findFile(name: string, files: Array<string>, isYaml: boolean, file?: string | null): string {
    const path = file ? checkPath(file) : undefined;
    const found = files.find(candidate => isYamlFile(candidate) === isYaml && (!path || candidate === path));
    if (!found) {
        throw new Error(`"${name}" needs ${path ? `"${path}" to be ` : ''}${isYaml ? 'a YAML' : 'an env'} file in "settings.files"`);
    }
    return found;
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

function checkYamlPath(path: unknown): string {
    if (!isValidPath(path)) {
        throw new Error(`"${path}" is not a valid path inside a YAML file`);
    }
    return path as string;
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
