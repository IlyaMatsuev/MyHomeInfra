import { confirm } from '@inquirer/prompts';
import { printMessage } from '@common';
import { hasAnyScript, hasScript } from '@manifest';
import type { CustomScript, InstallationTarget, Project, ProjectState, ScriptName } from '@manifest/manifest.interface';
import { getSudoPassword, markInstalled, readProject, runInteractive, runPlaybook } from '@server';
import { prepareSettings } from '@setting';

const PROJECT_PLAYBOOK = 'service.yaml';

const STATE_NOTES: Record<ProjectState, string> = {
    missing: ' (not downloaded)',
    'no-manifest': ' (no myhome.yaml)',
    invalid: ' (broken myhome.yaml)',
    ready: '',
};

export function getProjectName({ title, state }: Project): string {
    return title + STATE_NOTES[state];
}

export function getUninstallDisabledReason(targets: Array<InstallationTarget>): string | false {
    const installed = targets.filter(target => target.installed);
    if (!installed.length) {
        return '(not installed)';
    }
    return !installed.some(target => hasScript(target, 'uninstall')) && '(no uninstall script)';
}

async function runAction(
    { folder, dependencyName }: Pick<InstallationTarget, 'folder' | 'dependencyName'>,
    action: ScriptName | 'clone' | 'delete',
): Promise<boolean> {
    const variables = { service: folder, service_action: action, dependency: dependencyName };
    const sudoPassword = action === 'clone' ? undefined : await getSudoPassword();
    return runPlaybook([PROJECT_PLAYBOOK, '-e', JSON.stringify(variables)], sudoPassword);
}

export async function runScripts(target: InstallationTarget, action: ScriptName): Promise<boolean> {
    const after = target.scripts[`after_${action}`];
    // The playbook marks what it installs, but it only runs when there is an install script
    if (action === 'install' && !hasScript(target, 'install') && hasScript(target, 'uninstall')) {
        markInstalled(target);
    }
    if (!hasScript(target, action) && !after) {
        printMessage(`${target.title} is skipped: it has no ${action} script`);
        return true;
    }

    if (hasScript(target, action) && !(await runAction(target, action))) {
        printMessage(`${target.title} failed to ${action}, see the error above`);
        return false;
    }

    if (after && !(await runInteractive(target.folder, after))) {
        // The playbook has already marked it as uninstalled, which wouldn't let the user retry
        if (action === 'uninstall') {
            markInstalled(target);
        }
        printMessage(`${target.title}: the "after_${action}" script failed. Nothing was rolled back, run ${action} again to retry it`);
        return false;
    }
    printMessage(`${target.title} is ${action}ed`);
    return true;
}

export async function runCustomScript({ folder, title }: InstallationTarget, { description, run }: CustomScript): Promise<boolean> {
    const succeeded = await runInteractive(folder, run);
    printMessage(`${title}: "${description}" ${succeeded ? 'is done' : 'failed, see the error above'}`);
    return succeeded;
}

export async function installDependency(dependency: InstallationTarget): Promise<boolean> {
    await prepareSettings(dependency);
    return runScripts(dependency, 'install');
}

export async function installProject({ folder }: Pick<InstallationTarget, 'folder'>): Promise<boolean> {
    await getSudoPassword();
    if (!(await runAction({ folder }, 'clone'))) {
        printMessage(`${folder}: the download failed, see the error above`);
        return false;
    }

    const project = readProject(folder);
    if (project.state === 'invalid') {
        printMessage(`${project.title}: myhome.yaml is broken: ${project.error}`);
        return false;
    }
    if (!hasAnyScript(project, 'install')) {
        printMessage(`${project.title} is downloaded, but not installed: no install script in myhome.yaml`);
        return true;
    }

    for (const target of [project, ...project.dependencies]) {
        await prepareSettings(target);
    }
    for (const target of [...project.dependencies, project]) {
        if (!(await runScripts(target, 'install'))) {
            return false;
        }
    }
    return true;
}

export async function uninstallProject(project: Project): Promise<boolean> {
    for (const target of [project, ...project.dependencies.toReversed()].filter(({ installed }) => installed)) {
        if (!(await runScripts(target, 'uninstall'))) {
            return false;
        }
    }
    return true;
}

export async function confirmUninstall(targets: Array<InstallationTarget>, uninstall: () => Promise<boolean>): Promise<void> {
    const titles = targets
        .filter(({ installed }) => installed)
        .map(({ title }) => title)
        .join(', ');
    if (await confirm({ message: `Uninstall ${titles}? The data and settings stay on the server`, default: false })) {
        await uninstall();
    }
}

export async function deleteProject(project: Project): Promise<boolean> {
    const deleted = await runAction(project, 'delete');
    printMessage(`${project.title} ${deleted ? 'is deleted' : 'failed to be deleted, see the error above'}`);
    return deleted;
}
