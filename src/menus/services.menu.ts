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
            { name: 'Install', run: () => installService(service) },
            {
                name: 'Uninstall',
                run: () => confirmUninstall([service, ...service.dependencies], () => uninstallService(service)),
                disabled: !canRun(service, 'uninstall') && '(no uninstall script)',
            },
        ];
        if (service.files.length) {
            items.unshift({ name: 'Settings', run: () => showSettingsMenu(service, 'Settings', installService) });
        }
        if (service.dependencies.length) {
            items.unshift({ name: 'Manage dependencies', run: () => showDependenciesMenu(folder) });
        }
        return { message: getServiceName(service) + (service.error ? `: ${service.error}` : ''), items };
    });
}
