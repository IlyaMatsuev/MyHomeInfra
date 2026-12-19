// Interactive menu for managing the homelab: npm run menu
import { confirm, select } from '@inquirer/prompts';
import {
  confirmUninstall,
  installDependency,
  installHomelab,
  installService,
  readService,
  STATE_NOTES,
  uninstallHomelab
} from './actions.js';
import { loadConfig } from './config.js';
import { canUninstall, has } from './manifest.js';
import { readServices } from './server.js';
import { askVariable, readSettings, saveVariable, showValue } from './settings.js';

const BACK = Symbol('back');

const isCancel = error => error.name === 'ExitPromptError';

/**
 * Shows a menu until the user leaves it. "build" returns its current title and items: { name, run, disabled, key }.
 * "key" keeps the cursor on an item whose name can change.
 * Errors and Ctrl+C inside an item return to the menu, Ctrl+C in the menu itself leaves it.
 */
async function menu(build, backName = 'Back') {
  let position;
  while (true) {
    const { message, items } = build();
    let picked;
    try {
      picked = await select({
        message,
        pageSize: 20,
        default: position,
        choices: [
          ...items.map(({ name, key = name, disabled = false }) => ({ name, value: key, disabled })),
          { name: backName, value: BACK }
        ]
      });
    } catch (error) {
      if (isCancel(error)) return;
      throw error;
    }
    if (picked === BACK) return;

    position = picked;
    try {
      await items.find(({ name, key = name }) => key === picked).run();
    } catch (error) {
      console.log(isCancel(error) ? '\nCancelled\n' : `\nError: ${error.message}\n`);
    }
  }
}

/** Settings of a service or configs of a dependency. "reinstall" is offered after changes. */
async function settingsMenu(target, title, reinstall) {
  let changed = false;
  await menu(() => ({
    message: `${target.title} > ${title}`,
    items: readSettings(target).flatMap((settings, _, all) =>
      settings.variables.map(variable => ({
        key: `${settings.file}:${variable.name}`,
        name: `${all.length > 1 ? `${settings.file}: ` : ''}${variable.label}: ${showValue(variable)}`,
        disabled: !variable.secret && variable.value.includes('\n') && '(several lines, edit it in the file)',
        run: async () => {
          const value = await askVariable(variable);
          if (value === undefined) return;
          saveVariable(settings, variable, value);
          changed = true;
        }
      }))
    )
  }));

  const message = `The changes apply after a reinstall. Reinstall ${target.title} now?`;
  if (changed && (await confirm({ message, default: true }))) await reinstall(target);
}

const dependencyMenu = (folder, name) =>
  menu(() => {
    const dependency = readService(folder).dependencies.find(dependency => dependency.name === name);
    if (!dependency) throw new Error(`${name} is not in myhome.yaml anymore`);
    return {
      message: dependency.title,
      items: [
        {
          name: 'Configs',
          run: () => settingsMenu(dependency, 'Configs', installDependency),
          disabled: !dependency.files.length && '(none)'
        },
        {
          name: 'Install',
          run: () => installDependency(dependency),
          disabled: !has(dependency, 'install') && '(no install script)'
        },
        {
          name: 'Uninstall',
          run: () => confirmUninstall(dependency),
          disabled: !has(dependency, 'uninstall') && '(no uninstall script)'
        }
      ]
    };
  });

const dependenciesMenu = folder =>
  menu(() => {
    const service = readService(folder);
    return {
      message: `${service.title} > Dependencies`,
      items: service.dependencies.map(({ name, title }) => ({ name: title, run: () => dependencyMenu(folder, name) }))
    };
  });

const serviceMenu = folder =>
  menu(() => {
    const service = readService(folder);
    return {
      message: service.title + STATE_NOTES[service.state] + (service.error ? `: ${service.error}` : ''),
      items: [
        ...(service.dependencies.length
          ? [{ name: 'Manage dependencies', run: () => dependenciesMenu(folder) }]
          : []),
        ...(service.files.length
          ? [{ name: 'Settings', run: () => settingsMenu(service, 'Settings', installService) }]
          : []),
        { name: 'Install', run: () => installService(service) },
        {
          name: 'Uninstall',
          run: () => confirmUninstall(service),
          disabled: !canUninstall(service) && '(no uninstall script)'
        }
      ]
    };
  });

const servicesMenu = () =>
  menu(
    () => ({
      message: 'Services',
      items: readServices().map(service => ({
        key: service.folder,
        name: service.title + STATE_NOTES[service.state],
        run: () => serviceMenu(service.folder)
      }))
    }),
    'Back to Menu'
  );

const mainMenu = () =>
  menu(
    () => ({
      message: 'MyHome',
      items: [
        { name: 'Install homelab', run: installHomelab },
        { name: 'Services', run: servicesMenu },
        { name: 'Uninstall homelab', run: uninstallHomelab }
      ]
    }),
    'Exit'
  );

try {
  loadConfig();
  await mainMenu();
} catch (error) {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
}
