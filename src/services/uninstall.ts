import { confirm } from '@inquirer/prompts';
import type { Dependency, Service, Target } from '../manifest/manifest.interface.ts';
import { report, runScripts } from './actions.ts';

/** Uninstalls a service with its dependencies. The service goes first, since it needs them. Returns false when it failed. */
export async function uninstallService(service: Service): Promise<boolean> {
    return uninstallTargets([service, ...service.dependencies.toReversed()]);
}

export async function confirmServiceUninstall(service: Service): Promise<void> {
    if (await confirmUninstall([service, ...service.dependencies])) {
        await uninstallService(service);
    }
}

export async function confirmDependencyUninstall(dependency: Dependency): Promise<void> {
    if (await confirmUninstall([dependency])) {
        await uninstallTargets([dependency]);
    }
}

function confirmUninstall(targets: Array<Target>): Promise<boolean> {
    const titles = targets.map(({ title }) => title).join(', ');
    return confirm({ message: `Uninstall ${titles}? The data and settings stay on the server`, default: false });
}

async function uninstallTargets(targets: Array<Target>): Promise<boolean> {
    for (const target of targets) {
        if (!(await runScripts(target, 'uninstall'))) {
            return false;
        }
        report(`${target.title} is uninstalled`);
    }
    return true;
}
