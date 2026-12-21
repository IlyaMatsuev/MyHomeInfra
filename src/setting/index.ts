import { input, password } from '@inquirer/prompts';
import { initConfig } from '../config/index.ts';
import { readVariables, setVariable } from '../env-file/index.ts';
import type { SettingsFileDefinition, Target } from '../manifest/manifest.interface.ts';
import { readFiles, writeFile } from '../server/index.ts';
import type { EnvVariable, Setting, SettingsFile } from './setting.interface.ts';

export function readSettings({ folder, files }: Target): Array<SettingsFile> {
    const contents = readFiles(
        folder,
        files.flatMap(({ file, example }) => [file, example]),
    );

    return files.map((definition, i) => {
        const content = contents[i * 2] ?? null;
        const example = contents[i * 2 + 1] ?? '';
        const text = content ?? example;
        return { folder, file: definition.file, exists: content !== null, text, settings: describeSettings(definition, text, example) };
    });
}

export function saveSetting(file: SettingsFile, setting: Setting, value: string): void {
    const text = setVariable(file.text, setting.name, value);
    writeFile(file.folder, file.file, text);
    Object.assign(file, { text, exists: true });
    setting.value = value;
}

/**
 * Creates the missing files from their examples and asks for the missing required values.
 * Every answer is saved right away, so a cancelled install continues from the next one.
 */
export async function prepareSettings(target: Target): Promise<void> {
    const env = initConfig().repos.find(({ folder }) => folder === target.folder)?.env ?? {};

    for (const file of readSettings(target)) {
        if (!file.exists) {
            writeFile(file.folder, file.file, file.text);
        }

        for (const setting of file.settings.filter(({ required, value }) => required && !value)) {
            const value = env[setting.name] ?? (await askSetting(setting));
            if (value !== undefined) {
                saveSetting(file, setting, value);
            }
        }
    }
}

function describeSettings(definition: SettingsFileDefinition, text: string, example: string): Array<Setting> {
    const current = indexByName(readVariables(text));
    const examples = indexByName(readVariables(example));
    return definition.variables.map(setting => ({
        ...setting,
        value: current.get(setting.name)?.value ?? '',
        example: examples.get(setting.name)?.value ?? '',
        description: examples.get(setting.name)?.description || current.get(setting.name)?.description || '',
    }));
}

function indexByName(variables: Array<EnvVariable>): Map<string, EnvVariable> {
    return new Map(variables.map(variable => [variable.name, variable]));
}

const REQUIRED_MESSAGE = 'This value is required';

/** Asks for a new value. Returns undefined when it stays the same. */
export async function askSetting(setting: Setting): Promise<string | undefined> {
    if (setting.description) {
        console.log(`\n${setting.description}`);
    }
    return setting.secret ? askSecret(setting) : askText(setting);
}

export function formatSetting({ value, secret, required }: Setting): string {
    if (!value) {
        return required ? '(missing)' : '(empty)';
    }
    return secret ? '****' : value.replace(/\s*\n\s*/g, ' ');
}

async function askSecret({ label, value, required }: Setting): Promise<string | undefined> {
    const answer = await password({
        message: value ? `${label} (leave empty to keep the current one)` : label,
        mask: '*',
        validate: text => Boolean(text || value || !required) || REQUIRED_MESSAGE,
    });
    return answer || undefined;
}

async function askText({ label, value, example, required }: Setting): Promise<string | undefined> {
    if (example && example !== value) {
        console.log(`Example: ${example}`);
    }
    const answer = await input({
        message: label,
        default: value,
        prefill: 'editable',
        validate: text => Boolean(text.trim() || !required) || REQUIRED_MESSAGE,
    });
    return answer === value ? undefined : answer;
}
