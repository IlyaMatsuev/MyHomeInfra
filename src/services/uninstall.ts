import { confirm } from '@inquirer/prompts';
import type { Service, Target } from '../manifest/manifest.interface.ts';
import { runScripts } from './actions.ts';

/** Uninstalls a service with its dependencies. The service goes first, since it needs them. Returns false when it failed. */
export async function uninstallService(service: Service): Promise<boolean> {
    for (const target of [service, ...service.dependencies.toReversed()]) {
        if (!(await runScripts(target, 'uninstall'))) {
            return false;
        }
    }
    return true;
}

export async function confirmUninstall(targets: Array<Target>, uninstall: () => Promise<boolean>): Promise<void> {
    const titles = targets.map(({ title }) => title).join(', ');
    if (await confirm({ message: `Uninstall ${titles}? The data and settings stay on the server`, default: false })) {
        await uninstall();
    }
}
