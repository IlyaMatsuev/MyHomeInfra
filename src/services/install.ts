import type { Target } from '../manifest/manifest.interface.ts';
import { canRun } from '../manifest/manifest.ts';
import { readService } from '../server/files.ts';
import { getSudoPassword } from '../server/sudo.ts';
import { prepareSettings } from '../settings/settings.ts';
import { report, runAction, runScripts } from './actions.ts';

/** Installs a dependency, or a service without its dependencies. Returns false when it failed. */
export async function installTarget(target: Target): Promise<boolean> {
    await prepareSettings(target);
    const installed = await runScripts(target, 'install');
    if (installed) {
        report(`${target.title} is installed`);
    }
    return installed;
}

/**
 * Downloads the latest version of a service and installs it with its dependencies. Returns false when it failed.
 * A project that can't be installed is only reported, like in "npm run infra:install".
 */
export async function installService({ folder }: Pick<Target, 'folder'>): Promise<boolean> {
    // Asked before the long steps
    await getSudoPassword();
    if (!(await runAction({ folder }, 'clone'))) {
        report(`${folder}: the download failed, see the error above`);
        return false;
    }

    // The manifest is known only after the download
    const service = readService(folder);
    if (service.state === 'invalid') {
        report(`${service.title}: myhome.yaml is broken: ${service.error}`);
        return false;
    }
    if (!canRun(service, 'install')) {
        report(`${service.title} is downloaded, but not installed: no install script in myhome.yaml`);
        return true;
    }

    // All questions come before the long steps
    for (const target of [service, ...service.dependencies]) {
        await prepareSettings(target);
    }
    for (const target of [...service.dependencies, service]) {
        if (!(await installTarget(target))) {
            return false;
        }
    }
    return true;
}
