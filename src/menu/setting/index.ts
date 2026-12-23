import { confirm } from '@inquirer/prompts';
import type { InstallationTarget } from '@manifest/manifest.interface';
import { askSetting, formatSetting, readSettings, saveSetting } from '@setting';
import type { Setting } from '@setting/setting.interface';
import { showMenu } from '@menu';

const REINSTALL_MESSAGE = 'The changes apply after a reinstall. Reinstall now?';

export async function showSettingsMenu(
    target: InstallationTarget,
    title: string,
    reinstall: (target: InstallationTarget) => Promise<boolean>,
): Promise<void> {
    let changed = false;
    const changeSetting = async (setting: Setting) => {
        const value = await askSetting(setting);
        if (value !== undefined) {
            saveSetting(target, setting, value);
            changed = true;
        }
    };

    await showMenu(() => ({
        message: `${target.title} > ${title}`,
        items: readSettings(target).map(setting => ({
            key: `${setting.file}:${setting.name}`,
            name: `${setting.label}: ${formatSetting(setting)}`,
            run: () => changeSetting(setting),
            disabled: !setting.secret && setting.value.includes('\n') && '(several lines, edit it in the file)',
        })),
    }));

    if (changed && (await confirm({ message: REINSTALL_MESSAGE, default: true }))) {
        await reinstall(target);
    }
}
