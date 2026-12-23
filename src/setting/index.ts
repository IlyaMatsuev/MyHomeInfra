import { input, password, select } from '@inquirer/prompts';
import { printMessage } from '@common';
import { PAGE_SIZE } from '@common/constants';
import { initConfig } from '@config';
import { readVariables, setVariable } from '@env-file';
import type { InstallationTarget, SettingDefinition } from '@manifest/manifest.interface';
import { readFile, writeFile } from '@server';
import { isYamlFile, readValue, setValue } from '@yaml-file';
import type { YamlValue } from '@yaml-file/yaml-file.interface';
import type { Choice, Setting, SettingsFile } from './setting.interface.ts';

const REQUIRED_MESSAGE = 'This value is required';

export function readSettings({ folder, settings }: InstallationTarget): Array<Setting> {
    const files = new Map([...new Set(settings.map(({ file }) => file))].map(path => [path, readSettingsFile(folder, path)]));
    return settings.map(setting => describeSetting(setting, files.get(setting.file) as SettingsFile));
}

export function saveSetting({ folder }: InstallationTarget, setting: Setting, value: string): void {
    const text = changeText(setting, value);
    writeFile(folder, setting.file, text);
    setting.source.text = text;
}

export async function prepareSettings(target: InstallationTarget): Promise<void> {
    createMissingFiles(target);

    const env = initConfig().projects.repos.find(({ folder }) => folder === target.folder)?.env;
    for (const setting of readSettings(target).filter(({ required, value }) => required && !value)) {
        const configValue = isYamlFile(setting.file) ? '' : String(env?.[setting.name] ?? '');
        const value = configValue || (await askSetting(setting));
        if (value !== undefined) {
            // Saved right away, so a cancelled install continues from the next one
            saveSetting(target, setting, value);
        }
    }
}

export function getExamplePath(path: string): string {
    return path.replace(/^(.*?)(\.ya?ml)?$/, '$1.example$2');
}

export function describeSetting(definition: SettingDefinition, source: SettingsFile): Setting {
    const current = readText(definition, source.path, source.text);
    const example = readText(definition, getExamplePath(source.path), source.example);
    const comments = example.comments || current.comments;
    return { ...definition, value: current.value, exampleValue: example.value, comments, source };
}

export function changeText({ name, file, list, source }: Setting, value: string): string {
    return isYamlFile(file) ? setValue(source.text, name, value, { example: source.example, list }) : setVariable(source.text, name, value);
}

export async function askSetting(setting: Setting): Promise<string | undefined> {
    if (setting.comments) {
        printMessage(setting.comments);
    }
    if (setting.options.length) {
        return askOption(setting);
    }
    return setting.secret ? askSecret(setting) : askText(setting);
}

export function getChoices(setting: Setting): Array<Choice> {
    const { value: current, options, required } = setting;
    const choices = options.map(({ label, value }) => {
        const result = value === current || validate(setting, value);
        return { name: label, value, disabled: result !== true && `(${result})` };
    });
    if (options.some(({ value }) => value === current) || (required && !current)) {
        return choices;
    }
    return [{ name: formatSetting(setting), value: current, disabled: false }, ...choices];
}

export function formatSetting({ value, secret, required, options }: Setting): string {
    const option = options.find(candidate => candidate.value === value);
    if (option) {
        return option.label;
    }
    if (!value) {
        return required ? '(missing)' : '(empty)';
    }
    return secret ? '****' : value.replace(/\s*\n\s*/g, ' ');
}

function readText({ name }: SettingDefinition, path: string, text: string): YamlValue {
    if (!isYamlFile(path)) {
        return readVariables(text).find(variable => variable.name === name) ?? { value: '', comments: '' };
    }
    try {
        return readValue(text, name);
    } catch (error) {
        throw new Error(`${path}: ${(error as Error).message}`, { cause: error });
    }
}

function readSettingsFile(folder: string, path: string): SettingsFile {
    const example = readFile(folder, getExamplePath(path)) ?? '';
    return { path, text: readFile(folder, path) ?? example, example };
}

function createMissingFiles({ folder, files }: InstallationTarget): void {
    for (const path of files) {
        const example = readFile(folder, getExamplePath(path));
        if (example !== null && readFile(folder, path) === null) {
            writeFile(folder, path, example);
        }
    }
}

function validate(setting: Setting, value: string): true | string {
    try {
        changeText(setting, value);
        return true;
    } catch (error) {
        return (error as Error).message;
    }
}

async function askOption(setting: Setting): Promise<string | undefined> {
    const { value } = setting;
    const answer = await select({ message: getLabel(setting), pageSize: PAGE_SIZE, default: value, choices: getChoices(setting) });
    return answer === value ? undefined : answer;
}

async function askSecret(setting: Setting): Promise<string | undefined> {
    const { value, required } = setting;
    const label = getLabel(setting);
    const answer = await password({
        message: value ? `${label} (leave empty to keep the current one)` : label,
        mask: '*',
        validate: text => (text ? validate(setting, text) : Boolean(value || !required) || REQUIRED_MESSAGE),
    });
    return answer || undefined;
}

async function askText(setting: Setting): Promise<string | undefined> {
    const { value, exampleValue, required } = setting;
    if (exampleValue && exampleValue !== value) {
        printMessage(`Example: ${exampleValue}`);
    }
    const answer = await input({
        message: getLabel(setting),
        default: value,
        prefill: 'editable',
        validate: text => {
            if (required && !text.trim()) {
                return REQUIRED_MESSAGE;
            }
            return text === value || validate(setting, text);
        },
    });
    return answer === value ? undefined : answer;
}

function getLabel({ label, list }: Setting): string {
    return list ? `${label} (separated by commas)` : label;
}
