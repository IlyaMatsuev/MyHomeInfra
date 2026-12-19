import { confirm } from '@inquirer/prompts';
import { isCancel } from '../common/errors.ts';
import { hasScript } from '../manifest/manifest.ts';
import type { ScriptName, Service, Target } from '../manifest/manifest.interface.ts';
import { getSudoPassword } from '../server/sudo.ts';
import { runInteractive, runPlaybook } from '../server/terminal.ts';

export function report(message: string): void {
    console.log(`\n${message}\n`);
}

/** Runs one action of service.yaml. Returns false when it failed. */
export async function runAction(target: Pick<Target, 'folder' | 'dependency'>, action: ScriptName | 'clone' | 'delete'): Promise<boolean> {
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
export async function runForAll(services: Array<Service>, action: (service: Service) => Promise<boolean>): Promise<boolean> {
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
        report(`Error: ${(error as Error).message}`);
        return false;
    }
}
