export interface ProjectRepo {
    folder: string;
    url: string;
    env?: Record<string, unknown> | null;
}

export interface ProjectsConfig {
    dir: string;
    repos: Array<ProjectRepo>;
}

export interface Config {
    sshHost: string;
    projects: ProjectsConfig;
}

export interface ConfigFile {
    ssh?: { alias?: string } | null;
    projects?: Partial<ProjectsConfig> | null;
}
