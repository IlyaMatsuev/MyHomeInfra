import { checkbox, confirm, input } from '@inquirer/prompts';
import { initConfig } from '../config/config.ts';
import type { Service } from '../manifest/manifest.interface.ts';
import { canRun, canRunFully } from '../manifest/manifest.ts';
import { readServices } from '../server/files.ts';
import { getSudoPassword } from '../server/sudo.ts';
import { runPlaybook } from '../server/terminal.ts';
import { report, runAction, runForAll } from './actions.ts';
import { installService } from './install.ts';
import { getServiceName } from './service-name.ts';
import { uninstallService } from './uninstall.ts';

const PAGE_SIZE = 20;

export async function installHomelab(): Promise<void> {
    if (!(await confirm({ message: `Set up the server "${initConfig().host}"?`, default: false }))) {
        return;
    }
    if (!(await runPlaybook(['site.yaml', '--tags', 'base,ssh,github'], await getSudoPassword()))) {
        report('The server setup failed, see the error above');
        return;
    }

    const services = await checkbox({
        message: 'Services to install',
        pageSize: PAGE_SIZE,
        choices: readServices().map(service => ({ name: getServiceName(service), value: service, checked: true })),
    });
    await runForAll(services, installService);
}

export async function uninstallHomelab(): Promise<void> {
    const services = readServices()
        .filter(service => canRun(service, 'uninstall'))
        .toReversed();

    if (services.length) {
        const titles = services.map(({ title }) => title).join(', ');
        const message = `Uninstall ${titles} from "${initConfig().host}"? The data and settings stay`;
        if (!(await confirm({ message, default: false }))) {
            return;
        }
        // The containers of a failed one may still use the data
        if (!(await runForAll(services, uninstallService))) {
            return;
        }
    } else {
        report('There are no services with an uninstall script');
    }
    await deleteProjects();
}

async function deleteProjects(): Promise<void> {
    const downloaded = readServices().filter(({ state }) => state !== 'missing');
    if (!downloaded.length) {
        return;
    }

    const services = await checkbox({
        message: 'Project folders to DELETE with their data and settings (none by default)',
        pageSize: PAGE_SIZE,
        choices: downloaded.map(service => ({
            name:
                service.title +
                (canRunFully(service, 'uninstall') ? '' : ' (not everything has an uninstall script, it may still be running)'),
            value: service,
        })),
    });
    if (services.length && (await confirmDelete(services))) {
        await runForAll(services, deleteProject);
    }
}

async function confirmDelete(services: Array<Service>): Promise<boolean> {
    const { host, projectsDir } = initConfig();
    console.log(`\nThis can't be undone. To be deleted from "${host}":`);
    for (const { folder } of services) {
        console.log(`  ${projectsDir}/${folder}`);
    }

    const answer = await input({ message: `Type "${host}" to delete them, or leave empty to cancel` });
    if (answer !== host) {
        report('Nothing was deleted');
    }
    return answer === host;
}

async function deleteProject(service: Service): Promise<boolean> {
    const deleted = await runAction(service, 'delete');
    report(`${service.title} ${deleted ? 'is deleted' : 'failed to be deleted, see the error above'}`);
    return deleted;
}
