import { input, password } from '@inquirer/prompts';
import { printMessage } from '../common/index.ts';
import { initConfig } from '../config/index.ts';
import type { EnvVariable } from '../env-file/env-file.interface.ts';
import { readVariables, setVariable } from '../env-file/index.ts';
import type { InstallationTarget, SettingDefinition } from '../manifest/manifest.interface.ts';
import { readFile, writeFile } from '../server/index.ts';
import type { Setting, SettingsFile } from './setting.interface.ts';

const REQUIRED_MESSAGE = 'This value is required';

export function readSettings({ folder, envFile, settings }: InstallationTarget): SettingsFile {
    const content = readFile(folder, envFile);
    const example = readFile(folder, `${envFile}.example`) ?? '';
    const text = content ?? example;
    return { exists: content !== null, text, settings: describeSettings(settings, text, example) };
}

export function saveSetting({ folder, envFile }: InstallationTarget, file: SettingsFile, setting: Setting, value: string): void {
    const text = setVariable(file.text, setting.name, value);
    writeFile(folder, envFile, text);
    file.text = text;
}

export async function prepareSettings(target: InstallationTarget): Promise<void> {
    if (!target.settings.length) {
        return;
    }

    const env = initConfig().projects.repos.find(({ folder }) => folder === target.folder)?.env;
    const file = readSettings(target);
    if (!file.exists) {
        writeFile(target.folder, target.envFile, file.text);
    }

    for (const setting of file.settings.filter(({ required, value }) => required && !value)) {
        const value = String(env?.[setting.name] ?? '') || (await askSetting(setting));
        if (value !== undefined) {
            // Saved right away, so a cancelled install continues from the next one
            saveSetting(target, file, setting, value);
        }
    }
}

export async function askSetting(setting: Setting): Promise<string | undefined> {
    if (setting.comments) {
        printMessage(setting.comments);
    }
    return setting.secret ? askSecret(setting) : askText(setting);
}

export function formatSetting({ value, secret, required }: Setting): string {
    if (!value) {
        return required ? '(missing)' : '(empty)';
    }
    return secret ? '****' : value.replace(/\s*\n\s*/g, ' ');
}

function describeSettings(definitions: Array<SettingDefinition>, text: string, example: string): Array<Setting> {
    const current = indexByName(readVariables(text));
    const examples = indexByName(readVariables(example));
    return definitions.map(setting => ({
        ...setting,
        value: current.get(setting.name)?.value ?? '',
        exampleValue: examples.get(setting.name)?.value ?? '',
        comments: examples.get(setting.name)?.comments || current.get(setting.name)?.comments || '',
    }));
}

function indexByName(variables: Array<EnvVariable>): Map<string, EnvVariable> {
    return new Map(variables.map(variable => [variable.name, variable]));
}

async function askSecret({ label, value, required }: Setting): Promise<string | undefined> {
    const answer = await password({
        message: value ? `${label} (leave empty to keep the current one)` : label,
        mask: '*',
        validate: text => Boolean(text || value || !required) || REQUIRED_MESSAGE,
    });
    return answer || undefined;
}

async function askText({ label, value, exampleValue, required }: Setting): Promise<string | undefined> {
    if (exampleValue && exampleValue !== value) {
        printMessage(`Example: ${exampleValue}`);
    }
    const answer = await input({
        message: label,
        default: value,
        prefill: 'editable',
        validate: text => Boolean(text.trim() || !required) || REQUIRED_MESSAGE,
    });
    return answer === value ? undefined : answer;
}
