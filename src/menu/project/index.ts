import { hasAnyScript } from '../../manifest/index.ts';
import { confirmUninstall, getProjectName, installProject, uninstallProject } from '../../project/index.ts';
import { readProject, readProjects } from '../../server/index.ts';
import { showDependenciesMenu } from '../dependency/index.ts';
import { showMenu } from '../index.ts';
import type { MenuItem } from '../menu.interface.ts';
import { showSettingsMenu } from '../setting/index.ts';

export function showProjectsMenu(): Promise<void> {
    return showMenu(
        () => ({
            message: 'Services',
            items: readProjects().map(project => ({
                key: project.folder,
                name: getProjectName(project),
                run: () => showProjectMenu(project.folder),
            })),
        }),
        'Back to Menu',
    );
}

function showProjectMenu(folder: string): Promise<void> {
    return showMenu(() => {
        const project = readProject(folder);
        const items: Array<MenuItem> = [
            {
                name: 'Install',
                description: 'Downloads the latest version and installs it. Asks only for the missing required settings',
                run: () => installProject(project),
            },
            {
                name: 'Uninstall',
                description: 'Runs the uninstall scripts. The folder with the data stays on the server',
                run: () => confirmUninstall([project, ...project.dependencies], () => uninstallProject(project)),
                disabled: !hasAnyScript(project, 'uninstall') && '(no uninstall script)',
            },
        ];
        if (project.settings.length) {
            items.unshift({
                name: 'Settings',
                description: 'Change the settings, then reinstall to apply them',
                run: () => showSettingsMenu(project, 'Settings', installProject),
            });
        }
        if (project.dependencies.length) {
            items.unshift({
                name: 'Manage dependencies',
                description: 'Install, uninstall or configure the apps this service needs',
                run: () => showDependenciesMenu(folder),
            });
        }
        return { message: getProjectName(project) + (project.error ? `: ${project.error}` : ''), items };
    });
}
