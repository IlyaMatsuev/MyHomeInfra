import { installHomelab, uninstallHomelab } from '../services/homelab.ts';
import { showMenu } from './menu.ts';
import { showServicesMenu } from './services.menu.ts';

export function showMainMenu(): Promise<void> {
    return showMenu(
        () => ({
            message: 'MyHome',
            items: [
                { name: 'Install homelab', run: installHomelab },
                { name: 'Services', run: showServicesMenu },
                { name: 'Uninstall homelab', run: uninstallHomelab },
            ],
        }),
        'Exit',
    );
}
