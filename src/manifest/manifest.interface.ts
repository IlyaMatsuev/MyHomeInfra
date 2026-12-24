export type ScriptName = 'install' | 'uninstall';

type LifecycleScripts = Partial<Record<ScriptName | `${ScriptName}_root` | `after_${ScriptName}`, string>>;

export interface CustomScript {
    description: string;
    run: string;
}

export interface Scripts extends LifecycleScripts {
    custom: Array<CustomScript>;
}

export interface SettingOption {
    label: string;
    value: string;
}

export interface SettingDefinition {
    // The variable's name, or the path inside a YAML file. Not unique, since the files can have the same ones
    name: string;
    label: string;
    file: string;
    list: boolean;
    required: boolean;
    secret: boolean;
    options: Array<SettingOption>;
}

export interface InstallationTarget {
    folder: string;
    title: string;
    scripts: Scripts;
    files: Array<string>;
    settings: Array<SettingDefinition>;
    installed: boolean;
    dependencyName?: string;
}

export interface Dependency extends InstallationTarget {
    dependencyName: string;
}

export type ProjectState = 'missing' | 'no-manifest' | 'invalid' | 'ready';

export interface Project extends InstallationTarget {
    state: ProjectState;
    error?: string;
    dependencies: Array<Dependency>;
}

export interface OptionEntry {
    label?: string;
    value?: string | number | boolean | null;
}

export interface SettingEntry {
    env?: string | null;
    yaml?: string | null;
    label?: string;
    file?: string;
    list?: boolean;
    required?: boolean;
    secret?: boolean;
    options?: Array<OptionEntry> | null;
}

export interface SettingsEntry {
    files?: Array<string>;
    vars?: Array<SettingEntry>;
}

export type CustomScriptEntry = Partial<CustomScript> | null;

export interface ScriptsEntry extends LifecycleScripts {
    custom?: Array<CustomScriptEntry> | null;
}

export interface TargetEntry {
    title?: string;
    scripts?: ScriptsEntry | null;
    settings?: SettingsEntry;
}

export interface DependencyEntry extends TargetEntry {
    name: string;
}

export interface ManifestFile extends TargetEntry {
    dependencies?: Array<DependencyEntry>;
}
