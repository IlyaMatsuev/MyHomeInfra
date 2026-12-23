import type { SettingDefinition } from '@manifest/manifest.interface';

export interface Choice {
    name: string;
    value: string;
    disabled: string | false;
}

export interface SettingsFile {
    path: string;
    // The example's text when the file is missing
    text: string;
    example: string;
}

export interface Setting extends SettingDefinition {
    value: string;
    exampleValue: string;
    comments: string;
    source: SettingsFile;
}
