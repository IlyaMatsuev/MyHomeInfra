import type { Dependency } from '../manifest/manifest.interface.ts';
import { hasScript } from '../manifest/manifest.ts';
import { readService } from '../server/files.ts';
import { runScripts } from '../services/actions.ts';
import { installDependency } from '../services/install.ts';
import { confirmUninstall } from '../services/uninstall.ts';
import { showMenu } from './menu.ts';
import { showSettingsMenu } from './settings.menu.ts';

export function showDependenciesMenu(folder: string): Promise<void> {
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
