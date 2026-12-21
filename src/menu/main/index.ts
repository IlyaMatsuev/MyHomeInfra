import { installHomelab, uninstallHomelab } from '../../homelab/index.ts';
import { showMenu } from '../index.ts';
import { showProjectsMenu } from '../project/index.ts';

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
                    run: showProjectsMenu,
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
