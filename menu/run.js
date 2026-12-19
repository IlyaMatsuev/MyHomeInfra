import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { config, ROOT } from './config.js';
import { projectPath, quote } from './server.js';

/** Runs a command in this terminal. Returns true when it succeeded. */
function run(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    // Ctrl+C stops the command, not the menu
    const ignore = () => {};
    process.on('SIGINT', ignore);

    const child = spawn(command, args, { cwd: ROOT, env, stdio: 'inherit' });
    child.on('error', error => {
      process.off('SIGINT', ignore);
      reject(error.code === 'ENOENT' ? new Error(`${command} is not installed, see the README`) : error);
    });
    child.on('close', code => {
      process.off('SIGINT', ignore);
      resolve(code === 0);
    });
  });
}

export function runPlaybook(args, sudoPassword) {
  const env = { ...process.env, ANSIBLE_BECOME_ASK_PASS: 'false' };
  if (sudoPassword) {
    env.MYHOME_SUDO_PASSWORD = sudoPassword;
    env.ANSIBLE_BECOME_PASSWORD_FILE = join(ROOT, 'menu/sudo_password.sh');
  }
  return run('ansible-playbook', args, env);
}

/** Runs a project's script with a terminal, so it can ask for input. Ansible can't do that. */
export function runInteractive(folder, script) {
  const command = `cd ${projectPath(folder)} && . ~/.nvm/nvm.sh && { ${script}\n}`;
  return run('ssh', ['-t', '-o', 'ConnectTimeout=10', config.host, `bash -c ${quote(command)}`]);
}
