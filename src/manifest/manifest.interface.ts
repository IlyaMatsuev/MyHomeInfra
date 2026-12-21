export type ScriptName = 'install' | 'uninstall';

/** "install", "install_root", "after_install" and the same for "uninstall" */
export type Scripts = Partial<Record<ScriptName | `${ScriptName}_root` | `after_${ScriptName}`, string>>;

export interface SettingDefinition {
    name: string;
    label: string;
    required: boolean;
    secret: boolean;
}

export interface SettingsFileDefinition {
    file: string;
    // <file>.example
    example: string;
    variables: Array<SettingDefinition>;
}

/** Something that can be installed: a service or one of its dependencies */
export interface Target {
    folder: string;
    title: string;
    scripts: Scripts;
    files: Array<SettingsFileDefinition>;
    /** Only dependencies have it */
    dependency?: string;
}

export interface Dependency extends Target {
    dependency: string;
}

/** "missing" is not downloaded, "invalid" has a broken myhome.yaml */
export type ServiceState = 'missing' | 'no-manifest' | 'invalid' | 'ready';

/** A project from "projects.repos" in config.yaml */
export interface Service extends Target {
    state: ServiceState;
    error?: string;
    dependencies: Array<Dependency>;
}

/** The content of myhome.yaml. It's written by hand, so the lists and names are checked while reading it */
export interface ManifestFile {
    scripts?: Scripts;
    title?: string;
    envFile?: string;
    settings?: Array<SettingEntry>;
    dependencies?: Array<{ name: string; title?: string; scripts?: Scripts; envFile?: string; settings?: Array<SettingEntry> }>;
}

export interface SettingEntry {
    env: string;
    label?: string;
    required?: boolean;
    secret?: boolean;
}
