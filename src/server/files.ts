import { initConfig } from '../config/config.ts';
import type { Service, ServiceState } from '../manifest/manifest.interface.ts';
import { describeService } from '../manifest/manifest.ts';
import { projectPath, quote, readSsh } from './ssh.ts';

/** Reads the state and the manifest of every project in one connection. */
export function readServices(): Array<Service> {
    const { repos, projectsDir } = initConfig();
    const lines = readSsh(
        `for folder in ${repos.map(({ folder }) => quote(folder)).join(' ')}; do
            path="$(echo ${projectsDir})/$folder"
            if [ ! -d "$path/.git" ]; then echo missing
            elif [ ! -f "$path/myhome.yaml" ]; then echo no-manifest
            else echo "ready $(base64 < "$path/myhome.yaml" | tr -d '\\n')"; fi
        done`,
    ).split('\n');

    return repos.map(({ folder }, i) => {
        const [state, content] = (lines[i] ?? '').split(' ');
        return describeService(folder, state as ServiceState, decode(content));
    });
}

export function readService(folder: string): Service {
    const service = readServices().find(candidate => candidate.folder === folder);
    if (!service) {
        throw new Error(`${folder} is not in config.yaml`);
    }
    return service;
}

/** Reads files of a project in one connection. Missing ones are null. */
export function readFiles(folder: string, files: Array<string>): Array<string | null> {
    if (!files.length) {
        return [];
    }
    const lines = readSsh(
        `cd ${projectPath(folder)} || exit 1
        for file in ${files.map(quote).join(' ')}; do
            if [ -e "$file" ]; then content=$(base64 < "$file") || exit 1; echo "file $(echo "$content" | tr -d '\\n')"
            else echo missing; fi
        done`,
    ).split('\n');

    return files.map((_, i) => (lines[i] === 'missing' ? null : decode(lines[i]?.split(' ')[1])));
}

/**
 * Saves a project's file. The content is first received in full, so a lost connection can't leave half of a file.
 * It's then written into the existing file, which keeps its owner, permissions and Docker mounts. New files are private.
 */
export function writeFile(folder: string, file: string, content: string): void {
    readSsh(
        `umask 077
        cd ${projectPath(folder)} && mkdir -p "$(dirname ${quote(file)})" && tmp=$(mktemp) || exit 1
        trap 'rm -f "$tmp"' EXIT
        cat > "$tmp"
        [ "$(wc -c < "$tmp")" -eq ${Buffer.byteLength(content)} ] || { echo "The file was not received in full" >&2; exit 1; }
        cat "$tmp" > ${quote(file)}`,
        content,
    );
}

function decode(base64 = ''): string {
    return Buffer.from(base64, 'base64').toString('utf8');
}
