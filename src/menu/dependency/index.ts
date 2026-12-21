import { hasScript } from '../../manifest/index.ts';
import type { Dependency } from '../../manifest/manifest.interface.ts';
import { confirmUninstall, installDependency, runScripts } from '../../project/index.ts';
import { readProject } from '../../server/index.ts';
import { showMenu } from '../index.ts';
import { showSettingsMenu } from '../setting/index.ts';

export function showDependenciesMenu(folder: string): Promise<void> {
    return showMenu(() => {
        const { title, dependencies } = readProject(folder);
        return {
            message: `${title} > Dependencies`,
            items: dependencies.map(dependency => ({
                key: dependency.dependencyName,
                name: dependency.title,
                run: () => showDependencyMenu(folder, dependency.dependencyName),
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
                    disabled: !dependency.settings.length && '(none)',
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
    const found = readProject(folder).dependencies.find(({ dependencyName }) => dependencyName === name);
    if (!found) {
        throw new Error(`${name} is not in myhome.yaml anymore`);
    }
    return found;
}
