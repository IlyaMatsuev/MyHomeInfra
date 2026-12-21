import { confirm, select } from '@inquirer/prompts';
import { isCancel } from '../common/index.ts';
import { canRun, hasScript } from '../manifest/index.ts';
import type { Dependency, Target } from '../manifest/manifest.interface.ts';
import { readService, readServices } from '../server/index.ts';
import {
    confirmUninstall,
    getServiceName,
    installDependency,
    installHomelab,
    installService,
    runScripts,
    uninstallHomelab,
    uninstallService,
} from '../service/index.ts';
import { askSetting, formatSetting, readSettings, saveSetting } from '../setting/index.ts';
import type { Setting, SettingsFile } from '../setting/setting.interface.ts';

interface MenuItem {
    name: string;
    /** Shown under the menu when the item is highlighted */
    description?: string;
    run: () => Promise<unknown>;
    /** The reason why the item can't be picked */
    disabled?: string | false;
    /** Keeps the cursor on an item whose name can change. The name by default */
    key?: string;
}

interface Menu {
    message: string;
    items: Array<MenuItem>;
}

// Can't be a key of an item
const BACK = '\0back';

/**
 * Shows a menu until the user leaves it. "build" is called every time, so the menu is always up to date.
 * Errors and Ctrl+C inside an item return to the menu, Ctrl+C in the menu itself leaves it.
 */
async function showMenu(build: () => Menu, backName = 'Back'): Promise<void> {
    let key: string | undefined;
    while (true) {
        const { message, items } = build();
        key = await pickItem(message, items, backName, key);
        const item = items.find(candidate => getKey(candidate) === key);
        if (!item) {
            return;
        }

        try {
            await item.run();
        } catch (error) {
            console.log(isCancel(error) ? '\nCancelled\n' : `\n${error}\n`);
        }
    }
}

async function pickItem(message: string, items: Array<MenuItem>, backName: string, current?: string): Promise<string> {
    try {
        return await select({
            message,
            pageSize: 20,
            default: current,
            choices: [
                ...items.map(item => ({
                    name: item.name,
                    value: getKey(item),
                    description: item.description,
                    disabled: item.disabled || false,
                })),
                { name: backName, value: BACK },
            ],
        });
    } catch (error) {
        if (isCancel(error)) {
            return BACK;
        }
        throw error;
    }
}

function getKey({ name, key }: MenuItem): string {
    return key ?? name;
}

export function showMainMenu(): Promise<void> {
    return showMenu(
        () => ({
            message: 'MyHome',
            items: [
                {
                    name: 'Install homelab',
                    description: 'Sets up the server, then installs the services you pick',
                    run: installHomelab,
                },
                {
                    name: 'Services',
                    description: 'Install, uninstall or change the settings of each service',
                    run: showServicesMenu,
                },
                {
                    name: 'Uninstall homelab',
                    description:
                        'Uninstalls all services, then offers to delete their folders with the data. Docker and the server settings stay',
                    run: uninstallHomelab,
                },
            ],
        }),
        'Exit',
    );
}

function showServicesMenu(): Promise<void> {
    return showMenu(
        () => ({
            message: 'Services',
            items: readServices().map(service => ({
                key: service.folder,
                name: getServiceName(service),
                run: () => showServiceMenu(service.folder),
            })),
        }),
        'Back to Menu',
    );
}

function showServiceMenu(folder: string): Promise<void> {
    return showMenu(() => {
        const service = readService(folder);
        const items: Array<MenuItem> = [
            {
                name: 'Install',
                description: 'Downloads the latest version and installs it. Asks only for the missing required settings',
                run: () => installService(service),
            },
            {
                name: 'Uninstall',
                description: 'Runs the uninstall scripts. The folder with the data stays on the server',
                run: () => confirmUninstall([service, ...service.dependencies], () => uninstallService(service)),
                disabled: !canRun(service, 'uninstall') && '(no uninstall script)',
            },
        ];
        if (service.files.length) {
            items.unshift({
                name: 'Settings',
                description: 'Change the settings, then reinstall to apply them',
                run: () => showSettingsMenu(service, 'Settings', installService),
            });
        }
        if (service.dependencies.length) {
            items.unshift({
                name: 'Manage dependencies',
                description: 'Install, uninstall or configure the apps this service needs',
                run: () => showDependenciesMenu(folder),
            });
        }
        return { message: getServiceName(service) + (service.error ? `: ${service.error}` : ''), items };
    });
}

function showDependenciesMenu(folder: string): Promise<void> {
    return showMenu(() => {
        const { title, dependencies } = readService(folder);
        return {
            message: `${title} > Dependencies`,
            items: dependencies.map(({ dependency, title: name }) => ({
                key: dependency,
                name,
                run: () => showDependencyMenu(folder, dependency),
            })),
        };
    });
}

function showDependencyMenu(folder: string, name: string): Promise<void> {
    return showMenu(() => {
        const dependency = findDependency(folder, name);
        return {
            message: dependency.title,
            items: [
                {
                    name: 'Configs',
                    description: 'Change the config files, then reinstall to apply them',
                    run: () => showSettingsMenu(dependency, 'Configs', installDependency),
                    disabled: !dependency.files.length && '(none)',
                },
                {
                    name: 'Install',
                    description: 'Runs the install scripts',
                    run: () => installDependency(dependency),
                    disabled: !hasScript(dependency, 'install') && '(no install script)',
                },
                {
                    name: 'Uninstall',
                    description: 'Runs the uninstall scripts. Its data stays on the server',
                    run: () => confirmUninstall([dependency], () => runScripts(dependency, 'uninstall')),
                    disabled: !hasScript(dependency, 'uninstall') && '(no uninstall script)',
                },
            ],
        };
    });
}

function findDependency(folder: string, name: string): Dependency {
    const found = readService(folder).dependencies.find(({ dependency }) => dependency === name);
    if (!found) {
        throw new Error(`${name} is not in myhome.yaml anymore`);
    }
    return found;
}

/** Shows the settings of a service or the configs of a dependency, and offers to reinstall it after changes. */
async function showSettingsMenu(target: Target, title: string, reinstall: (target: Target) => Promise<boolean>): Promise<void> {
    let changed = false;
    const changeSetting = async (file: SettingsFile, setting: Setting) => {
        const value = await askSetting(setting);
        if (value !== undefined) {
            saveSetting(file, setting, value);
            changed = true;
        }
    };

    await showMenu(() => {
        const files = readSettings(target);
        return {
            message: `${target.title} > ${title}`,
            items: files.flatMap(file =>
                file.settings.map(setting => ({
                    key: `${file.file}:${setting.name}`,
                    name: `${files.length > 1 ? `${file.file}: ` : ''}${setting.label}: ${formatSetting(setting)}`,
                    run: () => changeSetting(file, setting),
                    disabled: !setting.secret && setting.value.includes('\n') && '(several lines, edit it in the file)',
                })),
            ),
        };
    });

    const message = `The changes apply after a reinstall. Reinstall ${target.title} now?`;
    if (changed && (await confirm({ message, default: true }))) {
        await reinstall(target);
    }
}
