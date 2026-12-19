import { confirm } from '@inquirer/prompts';
import type { Target } from '../manifest/manifest.interface.ts';
import { askSetting, formatSetting } from '../settings/prompts.ts';
import type { Setting, SettingsFile } from '../settings/settings.interface.ts';
import { readSettings, saveSetting } from '../settings/settings.ts';
import { showMenu } from './menu.ts';

/** Shows the settings of a service or the configs of a dependency, and offers to reinstall it after changes. */
export async function showSettingsMenu(target: Target, title: string, reinstall: (target: Target) => Promise<boolean>): Promise<void> {
    let changed = false;
    const changeSetting = async (file: SettingsFile, setting: Setting) => {
        const value = await askSetting(setting);
        if (value !== undefined) {
            saveSetting(file, setting, value);
            changed = true;
        }
    };

    await showMenu(() => {
        const files = readSettings(target);
        return {
            message: `${target.title} > ${title}`,
            items: files.flatMap(file =>
                file.settings.map(setting => ({
                    key: `${file.file}:${setting.name}`,
                    name: `${files.length > 1 ? `${file.file}: ` : ''}${setting.label}: ${formatSetting(setting)}`,
                    run: () => changeSetting(file, setting),
                    disabled: !setting.secret && setting.value.includes('\n') && '(several lines, edit it in the file)',
                })),
            ),
        };
    });

    const message = `The changes apply after a reinstall. Reinstall ${target.title} now?`;
    if (changed && (await confirm({ message, default: true }))) {
        await reinstall(target);
    }
}
