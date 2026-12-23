import type { SettingDefinition } from '@manifest/manifest.interface';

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
    // Shared by all the settings in this file, so each of them sees the saved changes
    source: SettingsFile;
}
