import type { SettingDefinition, SettingsFileDefinition, Target } from '../manifest/manifest.interface.ts';
import { initConfig } from '../config/config.ts';
import { readFiles, writeFile } from '../server/files.ts';
import { readVariables, setVariable } from './env-file.ts';
import { askSetting } from './prompts.ts';
import type { EnvVariable, Setting, SettingsFile } from './settings.interface.ts';

/** Reads the settings of a service or the configs of a dependency from the server. */
export function readSettings({ folder, files }: Target): Array<SettingsFile> {
    const contents = readFiles(
        folder,
        files.flatMap(({ file, example }) => [file, example ?? file]),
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
    const definitions = definition.variables ?? defineAll(definition, [...current.keys(), ...examples.keys()]);

    return definitions.map(setting => ({
        ...setting,
        value: current.get(setting.name)?.value ?? '',
        example: examples.get(setting.name)?.value ?? '',
        description: examples.get(setting.name)?.description || current.get(setting.name)?.description || '',
    }));
}

function defineAll({ required, secret }: SettingsFileDefinition, names: Array<string>): Array<SettingDefinition> {
    return [...new Set([...names, ...required])].map(name => ({
        name,
        label: name,
        required: required.includes(name),
        secret: secret.includes(name),
    }));
}

function indexByName(variables: Array<EnvVariable>): Map<string, EnvVariable> {
    return new Map(variables.map(variable => [variable.name, variable]));
}
