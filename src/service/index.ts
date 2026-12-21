import { checkbox, confirm, input } from '@inquirer/prompts';
import { isCancel } from '../common/index.ts';
import { initConfig } from '../config/index.ts';
import { canRun, canRunFully, hasScript } from '../manifest/index.ts';
import type { ScriptName, Service, ServiceState, Target } from '../manifest/manifest.interface.ts';
import { getSudoPassword, readService, readServices, runInteractive, runPlaybook } from '../server/index.ts';
import { prepareSettings } from '../setting/index.ts';

const PAGE_SIZE = 20;

const STATE_NOTES: Record<ServiceState, string> = {
    missing: ' (not downloaded)',
    'no-manifest': ' (no myhome.yaml)',
    invalid: ' (broken myhome.yaml)',
    ready: '',
};

function report(message: string): void {
    console.log(`\n${message}\n`);
}

/** Runs one action of service.yaml. Returns false when it failed. */
async function runAction(target: Pick<Target, 'folder' | 'dependency'>, action: ScriptName | 'clone' | 'delete'): Promise<boolean> {
    const variables = { service: target.folder, service_action: action, dependency: target.dependency };
    const sudoPassword = action === 'clone' ? undefined : await getSudoPassword();
    return runPlaybook(['service.yaml', '-e', JSON.stringify(variables)], sudoPassword);
}

/** Runs the target's scripts for the action, then the "after_" one in this terminal, and reports the result. Returns false when one failed. */
export async function runScripts(target: Target, action: ScriptName): Promise<boolean> {
    const after = target.scripts[`after_${action}`];
    if (!hasScript(target, action) && !after) {
        report(`${target.title} is skipped: it has no ${action} script`);
        return true;
    }

    if (hasScript(target, action) && !(await runAction(target, action))) {
        report(`${target.title} failed to ${action}, see the error above`);
        return false;
    }

    if (after && !(await runInteractive(target.folder, after))) {
        report(`${target.title}: the "after_${action}" script failed. Nothing was rolled back, run ${action} again to retry it`);
        return false;
    }
    report(`${target.title} is ${action}ed`);
    return true;
}

/** Runs the action for every service, asking whether to go on after a failure. Returns false when one failed. */
async function runForAll(services: Array<Service>, action: (service: Service) => Promise<boolean>): Promise<boolean> {
    const failed: Array<string> = [];
    for (const service of services) {
        if (await runSafely(() => action(service))) {
            continue;
        }
        failed.push(service.title);
        if (service !== services.at(-1) && !(await confirm({ message: 'Continue with the other services?', default: true }))) {
            break;
        }
    }

    if (failed.length) {
        report(`Failed: ${failed.join(', ')}`);
    }
    return !failed.length;
}

/** Reports an error as a failure, so it doesn't stop the other services. Ctrl+C still does. */
async function runSafely(action: () => Promise<boolean>): Promise<boolean> {
    try {
        return await action();
    } catch (error) {
        if (isCancel(error)) {
            throw error;
        }
        report(String(error));
        return false;
    }
}

/** The title with a note when the service can't be used yet */
export function getServiceName({ title, state }: Service): string {
    return title + STATE_NOTES[state];
}

/** Returns false when it failed. */
export async function installDependency(dependency: Target): Promise<boolean> {
    await prepareSettings(dependency);
    return runScripts(dependency, 'install');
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
        if (!(await runScripts(target, 'install'))) {
            return false;
        }
    }
    return true;
}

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
