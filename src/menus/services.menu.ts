import { canRun } from '../manifest/manifest.ts';
import { readService, readServices } from '../server/files.ts';
import { installService } from '../services/install.ts';
import { getServiceName } from '../services/service-name.ts';
import { confirmUninstall, uninstallService } from '../services/uninstall.ts';
import { showDependenciesMenu } from './dependencies.menu.ts';
import { showMenu, type MenuItem } from './menu.ts';
import { showSettingsMenu } from './settings.menu.ts';

export function showServicesMenu(): Promise<void> {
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
