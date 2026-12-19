import { spawnSync } from 'node:child_process';
import { config } from './config.js';
import { describeService } from './manifest.js';

export const quote = value => `'${String(value).replaceAll("'", `'\\''`)}'`;

// projectsDir isn't quoted, so "~" is expanded on the server, like the Ansible role does
export const projectPath = folder => `"$(echo ${config.projectsDir})"/${quote(folder)}`;

/** The input goes through stdin, so secrets don't show up in the process list. */
function ssh(command, input = '') {
  const { status, stdout, stderr, error } = spawnSync(
    'ssh',
    ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', config.host, command],
    { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  if (error) throw error;
  if (status === 255) throw new Error(`Can't connect to "${config.host}": ${stderr.trim()}`);
  return { status, stdout, stderr };
}

function run(command, input) {
  const { status, stdout, stderr } = ssh(command, input);
  if (status !== 0) throw new Error(stderr.trim() || `The command on "${config.host}" failed`);
  return stdout;
}

const decode = base64 => Buffer.from(base64, 'base64').toString('utf8');

/** Reads the state and the manifest of every project in one connection. */
export function readServices() {
  const lines = run(
    `for folder in ${config.repos.map(repo => quote(repo.folder)).join(' ')}; do
      path="$(echo ${config.projectsDir})/$folder"
      if [ ! -d "$path/.git" ]; then echo missing
      elif [ ! -f "$path/myhome.yaml" ]; then echo no-manifest
      else echo "ready $(base64 < "$path/myhome.yaml" | tr -d '\\n')"; fi
    done`
  ).split('\n');

  return config.repos.map(({ folder }, i) => {
    const [state, content = ''] = lines[i].split(' ');
    return describeService(folder, state, decode(content));
  });
}

/** Reads files of a project in one connection. Missing ones are null. */
export function readFiles(folder, files) {
  if (!files.length) return [];
  const lines = run(
    `cd ${projectPath(folder)} || exit 1
    for file in ${files.map(quote).join(' ')}; do
      if [ -e "$file" ]; then content=$(base64 < "$file") || exit 1; echo "file $(echo "$content" | tr -d '\\n')"
      else echo missing; fi
    done`
  ).split('\n');

  return files.map((_, i) => (lines[i] === 'missing' ? null : decode(lines[i].split(' ')[1] ?? '')));
}

/**
 * Saves a project's file. The content is first received in full, so a lost connection can't leave half of a file.
 * It's then written into the existing file, which keeps its owner, permissions and Docker mounts. New files are private.
 */
export function writeFile(folder, file, content) {
  run(
    `umask 077
    cd ${projectPath(folder)} && mkdir -p "$(dirname ${quote(file)})" && tmp=$(mktemp) || exit 1
    trap 'rm -f "$tmp"' EXIT
    cat > "$tmp"
    [ "$(wc -c < "$tmp")" -eq ${Buffer.byteLength(content)} ] || { echo "The file was not received in full" >&2; exit 1; }
    cat "$tmp" > ${quote(file)}`,
    content
  );
}

/** True when sudo accepts the password. */
export const checkSudo = password => ssh("sudo -k -S -p '' true", `${password}\n`).status === 0;
