import type { EnvVariable } from '../env-file/env-file.interface.ts';
import type { SettingDefinition } from '../manifest/manifest.interface.ts';

export interface Setting extends SettingDefinition, EnvVariable {
    exampleValue: string;
}

export interface SettingsFile {
    exists: boolean;
    text: string;
    settings: Array<Setting>;
}
