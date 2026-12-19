import { checkbox, confirm, input, password } from '@inquirer/prompts';
import { config } from './config.js';
import { canInstall, canUninstall, has } from './manifest.js';
import { runInteractive, runPlaybook } from './run.js';
import { checkSudo, readServices } from './server.js';
import { prepareSettings } from './settings.js';

export const STATE_NOTES = {
  missing: ' (not downloaded)',
  'no-manifest': ' (no myhome.yaml)',
  invalid: ' (broken myhome.yaml)',
  ready: ''
};

let sudoPassword;

/** Asks for the sudo password once per session. Empty is for a server where sudo doesn't need one. */
async function getSudoPassword() {
  while (sudoPassword === undefined) {
    const answer = await password({ message: `sudo password on ${config.host}`, mask: '*' });
    if (checkSudo(answer)) sudoPassword = answer;
    else console.log("The server didn't accept it, try again");
  }
  return sudoPassword;
}

export const readService = folder => readServices().find(service => service.folder === folder);

/** "target" is a service, or one of its dependencies */
const runAction = async ({ folder, name }, action) =>
  runPlaybook(
    ['service.yaml', '-e', JSON.stringify({ service: folder, service_action: action, ...(name && { dependency: name }) })],
    action === 'clone' ? undefined : await getSudoPassword()
  );

const report = message => console.log(`\n${message}\n`);

/** Runs the target's scripts for the action, then the "after_" one in this terminal. Returns false when one failed. */
async function runScripts(target, action) {
  if (has(target, action) && !(await runAction(target, action))) {
    report(`${target.title} failed to ${action}, see the error above`);
    return false;
  }

  const after = target.scripts[`after_${action}`];
  if (after && !(await runInteractive(target.folder, after))) {
    report(`${target.title}: the "after_${action}" script failed. Nothing was rolled back, run ${action} again to retry it`);
    return false;
  }
  return true;
}

/** Returns false when it failed. */
export async function installDependency(dependency) {
  await prepareSettings(dependency);
  const installed = await runScripts(dependency, 'install');
  if (installed) report(`${dependency.title} is installed`);
  return installed;
}

/** Returns false when it failed. A project that can't be installed is only reported, like in "npm run infra:install". */
export async function installService({ folder }) {
  // Asked before the long steps
  await getSudoPassword();
  if (!(await runAction({ folder }, 'clone'))) {
    report(`${folder}: the download failed, see the error above`);
    return false;
  }

  // The manifest is known only after the download
  const service = readService(folder);
  if (service.state === 'invalid') {
    report(`${service.title}: myhome.yaml is broken: ${service.error}`);
    return false;
  }
  if (!canInstall(service)) {
    report(`${service.title} is downloaded, but not installed: no install script in myhome.yaml`);
    return true;
  }

  // All questions come before the long steps
  for (const target of [service, ...service.dependencies]) await prepareSettings(target);
  for (const dependency of service.dependencies) {
    if (!(await installDependency(dependency))) return false;
  }
  if (!(await runScripts(service, 'install'))) return false;
  report(`${service.title} is installed`);
  return true;
}

/** The service goes first, since it needs its dependencies. */
async function uninstall(service) {
  for (const target of [service, ...(service.dependencies ?? []).toReversed()]) {
    if (!(await runScripts(target, 'uninstall'))) return false;
  }
  report(`${service.title} is uninstalled`);
  return true;
}

/** "target" is a service, or one of its dependencies */
export async function confirmUninstall(target) {
  const names = [target, ...(target.dependencies ?? [])].map(({ title }) => title).join(', ');
  const message = `Uninstall ${names}? The data and settings stay on the server`;
  if (await confirm({ message, default: false })) await uninstall(target);
}

const serviceChoices = (services, checked) =>
  services.map(service => ({ name: service.title + STATE_NOTES[service.state], value: service, checked }));

/** Runs the action for every service, asking whether to go on after a failure. Returns the failed ones. */
async function runForAll(services, action) {
  const failed = [];
  for (const [i, service] of services.entries()) {
    if (await action(service)) continue;
    failed.push(service);
    const isLast = i === services.length - 1;
    if (!isLast && !(await confirm({ message: 'Continue with the other services?', default: true }))) break;
  }
  if (failed.length) report(`Failed: ${failed.map(({ title }) => title).join(', ')}`);
  return failed;
}

export async function installHomelab() {
  if (!(await confirm({ message: `Set up the server "${config.host}"?`, default: false }))) return;
  if (!(await runPlaybook(['site.yaml', '--tags', 'base,ssh,github'], await getSudoPassword()))) {
    report('The server setup failed, see the error above');
    return;
  }

  const services = await checkbox({
    message: 'Services to install',
    pageSize: 20,
    choices: serviceChoices(readServices(), true)
  });
  await runForAll(services, installService);
}

export async function uninstallHomelab() {
  const services = readServices().filter(canUninstall).toReversed();
  if (services.length) {
    const message = `Uninstall ${services.map(({ title }) => title).join(', ')} from "${config.host}"? The data and settings stay`;
    if (!(await confirm({ message, default: false }))) return;
    // Their containers may still use the data
    if ((await runForAll(services, uninstall)).length) return;
  } else {
    report('There are no services with an uninstall script');
  }
  await deleteProjects();
}

async function deleteProjects() {
  const downloaded = readServices().filter(({ state }) => state !== 'missing');
  if (!downloaded.length) return;

  const services = await checkbox({
    message: 'Project folders to DELETE with their data and settings (none by default)',
    pageSize: 20,
    choices: downloaded.map(service => ({
      name: service.title + (canUninstall(service) ? '' : ' (no uninstall script, it may still be running)'),
      value: service
    }))
  });
  if (!services.length) return;

  console.log(`\nThis can't be undone. To be deleted from "${config.host}":`);
  for (const { folder } of services) console.log(`  ${config.projectsDir}/${folder}`);
  const answer = await input({ message: `Type "${config.host}" to delete them, or leave empty to cancel` });
  if (answer !== config.host) {
    report('Nothing was deleted');
    return;
  }
  await runForAll(services, async service => {
    const deleted = await runAction(service, 'delete');
    report(`${service.title} ${deleted ? 'is deleted' : 'failed to be deleted, see the error above'}`);
    return deleted;
  });
}
