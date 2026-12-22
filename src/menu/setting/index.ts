import { confirm } from '@inquirer/prompts';
import type { InstallationTarget } from '@manifest/manifest.interface';
import { askSetting, formatSetting, readSettings, saveSetting } from '@setting';
import type { Setting, SettingsFile } from '@setting/setting.interface';
import { showMenu } from '@menu';

const REINSTALL_MESSAGE = 'The changes apply after a reinstall. Reinstall now?';

export async function showSettingsMenu(
    target: InstallationTarget,
    title: string,
    reinstall: (target: InstallationTarget) => Promise<boolean>,
): Promise<void> {
    let changed = false;
    const changeSetting = async (file: SettingsFile, setting: Setting) => {
        const value = await askSetting(setting);
        if (value !== undefined) {
            saveSetting(target, file, setting, value);
            changed = true;
        }
    };

    await showMenu(() => {
        const file = readSettings(target);
        return {
            message: `${target.title} > ${title}`,
            items: file.settings.map(setting => ({
                key: setting.name,
                name: `${setting.label}: ${formatSetting(setting)}`,
                run: () => changeSetting(file, setting),
                disabled: !setting.secret && setting.value.includes('\n') && '(several lines, edit it in the file)',
            })),
        };
    });

    if (changed && (await confirm({ message: REINSTALL_MESSAGE, default: true }))) {
        await reinstall(target);
    }
}
