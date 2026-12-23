import { checkbox, confirm, input } from '@inquirer/prompts';
import { isCancel, printMessage } from '@common';
import { PAGE_SIZE } from '@common/constants';
import { initConfig } from '@config';
import type { Project } from '@manifest/manifest.interface';
import { deleteProject, getProjectName, getUninstallDisabledReason, installProject, uninstallProject } from '@project';
import { getSudoPassword, readProjects, runPlaybook } from '@server';
import { connectToServer } from '@setup';

const HOMELAB_PLAYBOOK = process.env.MYHOME_HOMELAB_PLAYBOOK || 'site.yaml';
const SERVER_ROLES = process.env.MYHOME_SERVER_ROLES || 'base,ssh,github';

export async function installHomelab(): Promise<void> {
    if (!(await confirm({ message: `Set up the server "${initConfig().sshHost}"?`, default: false }))) {
        return;
    }
    if (!(await connectToServer())) {
        return;
    }
    if (!(await runPlaybook([HOMELAB_PLAYBOOK, '--tags', SERVER_ROLES], await getSudoPassword()))) {
        printMessage('The server setup failed, see the error above');
        return;
    }

    const projects = await checkbox({
        message: 'Services to install',
        pageSize: PAGE_SIZE,
        choices: readProjects().map(project => ({ name: getProjectName(project), value: project, checked: true })),
    });
    await runForAll(projects, installProject);
}

export async function uninstallHomelab(): Promise<void> {
    const projects = readProjects()
        .filter(project => !getUninstallDisabledReason([project, ...project.dependencies]))
        .toReversed();

    if (projects.length) {
        const titles = projects.map(({ title }) => title).join(', ');
        const message = `Uninstall ${titles} from "${initConfig().sshHost}"? The data and settings stay`;
        if (!(await confirm({ message, default: false })) || !(await runForAll(projects, uninstallProject))) {
            return;
        }
    } else {
        printMessage('There are no installed services with an uninstall script');
    }
    await deleteProjects();
}

async function runForAll(projects: Array<Project>, action: (project: Project) => Promise<boolean>): Promise<boolean> {
    const failed: Array<string> = [];
    for (const project of projects) {
        if (await runSafely(() => action(project))) {
            continue;
        }
        failed.push(project.title);
        if (project !== projects.at(-1) && !(await confirm({ message: 'Continue with the other services?', default: true }))) {
            break;
        }
    }

    if (failed.length) {
        printMessage(`Failed: ${failed.join(', ')}`);
    }
    return !failed.length;
}

async function runSafely(action: () => Promise<boolean>): Promise<boolean> {
    try {
        return await action();
    } catch (error) {
        if (isCancel(error)) {
            throw error;
        }
        printMessage(String(error));
        return false;
    }
}

async function deleteProjects(): Promise<void> {
    const downloaded = readProjects().filter(({ state }) => state !== 'missing');
    if (!downloaded.length) {
        return;
    }

    const projects = await checkbox({
        message: 'Project folders to DELETE with their data and settings (none by default)',
        pageSize: PAGE_SIZE,
        choices: downloaded.map(project => ({ name: getProjectName(project), value: project })),
    });
    if (projects.length && (await confirmDelete(projects))) {
        await runForAll(projects, deleteProject);
    }
}

async function confirmDelete(projects: Array<Project>): Promise<boolean> {
    const { sshHost, projects: config } = initConfig();
    const paths = projects.map(({ folder }) => `  ${config.dir}/${folder}`).join('\n');
    printMessage(
        `This can't be undone. Services and dependencies without an uninstall script may still be running.\nTo be deleted from "${sshHost}":\n${paths}`,
    );

    const answer = await input({ message: `Type "${sshHost}" to delete them, or leave empty to cancel` });
    if (answer !== sshHost) {
        printMessage('Nothing was deleted');
    }
    return answer === sshHost;
}
