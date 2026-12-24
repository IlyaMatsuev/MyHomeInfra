import { confirmUninstall, getProjectName, getUninstallDisabledReason, installProject, uninstallProject } from '@project';
import { readProject, readProjects } from '@server';
import { showDependenciesMenu } from '@menu/dependency';
import { showMenu } from '@menu';
import type { MenuItem } from '@menu/menu.interface';
import { getCustomScriptItems } from '@menu/script';
import { showSettingsMenu } from '@menu/setting';

export function showProjectsMenu(): Promise<void> {
    return showMenu(() => ({
        message: 'Services',
        items: readProjects().map(project => ({
            key: project.folder,
            name: getProjectName(project),
            run: () => showProjectMenu(project.folder),
        })),
    }));
}

function showProjectMenu(folder: string): Promise<void> {
    return showMenu(() => {
        const project = readProject(folder);
        const targets = [project, ...project.dependencies];
        const items: Array<MenuItem> = [
            {
                name: 'Install',
                description: 'Downloads the latest version and installs it. Asks only for the missing required settings',
                run: () => installProject(project),
            },
            {
                name: 'Uninstall',
                description: 'Runs the uninstall scripts. The folder with the data stays on the server',
                run: () => confirmUninstall(targets, () => uninstallProject(project)),
                disabled: getUninstallDisabledReason(targets),
            },
            ...getCustomScriptItems(project),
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
