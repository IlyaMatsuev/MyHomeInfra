import type { EnvVariable } from '@env-file/env-file.interface';
import type { SettingDefinition } from '@manifest/manifest.interface';

export interface Setting extends SettingDefinition, EnvVariable {
    exampleValue: string;
}

export interface SettingsFile {
    exists: boolean;
    text: string;
    settings: Array<Setting>;
}
