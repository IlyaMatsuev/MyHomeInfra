export interface ProjectRepo {
    folder: string;
    url: string;
    env?: Record<string, unknown> | null;
}

export interface ProjectsConfig {
    dir: string;
    repos: Array<ProjectRepo>;
}

export interface SshConfig {
    alias?: string;
    server_ip?: string | null;
    server_user?: string | null;
    public_port?: number | null;
}

export interface Config {
    sshHost: string;
    ssh: SshConfig;
    domain?: string | null;
    projects: ProjectsConfig;
}

export interface ConfigFile {
    ssh?: SshConfig | null;
    dns?: { domain?: string | null } | null;
    projects?: Partial<ProjectsConfig> | null;
}
