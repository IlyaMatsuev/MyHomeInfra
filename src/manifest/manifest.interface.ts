export type ScriptName = 'install' | 'uninstall';

export type Scripts = Partial<Record<ScriptName | `${ScriptName}_root` | `after_${ScriptName}`, string>>;

export interface SettingDefinition {
    name: string;
    label: string;
    required: boolean;
    secret: boolean;
}

export interface InstallationTarget {
    folder: string;
    title: string;
    scripts: Scripts;
    envFile: string;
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

export interface SettingEntry {
    env: string;
    label?: string;
    required?: boolean;
    secret?: boolean;
}

export interface TargetEntry {
    title?: string;
    scripts?: Scripts;
    envFile?: string;
    settings?: Array<SettingEntry>;
}

export interface DependencyEntry extends TargetEntry {
    name: string;
}

export interface ManifestFile extends TargetEntry {
    dependencies?: Array<DependencyEntry>;
}
