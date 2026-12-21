import type { SettingDefinition } from '../manifest/manifest.interface.ts';

export interface EnvVariable {
    name: string;
    value: string;
    /** The comments above it */
    description: string;
}

export interface Setting extends SettingDefinition, EnvVariable {
    /** The value from the example file */
    example: string;
}

export interface SettingsFile {
    folder: string;
    file: string;
    exists: boolean;
    /** The example's content when the file doesn't exist yet */
    text: string;
    settings: Array<Setting>;
}
