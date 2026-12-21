export interface ProjectRepo {
    folder: string;
    url: string;
    env: Record<string, string>;
}

export interface Config {
    /** SSH alias of the server */
    host: string;
    projectsDir: string;
    repos: Array<ProjectRepo>;
}

/** The parts of group_vars/homelab/config.yaml that the menu reads */
export interface ConfigFile {
    ssh?: { alias?: string } | null;
    projects?: {
        dir?: string;
        repos?: Array<{ folder: string; url: string; env?: Record<string, unknown> | null }>;
    } | null;
}
