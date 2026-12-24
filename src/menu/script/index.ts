import { canRunCustomScripts } from '@manifest';
import type { InstallationTarget } from '@manifest/manifest.interface';
import type { MenuItem } from '@menu/menu.interface';
import { runCustomScript } from '@project';

export function getCustomScriptItems(target: InstallationTarget): Array<MenuItem> {
    return target.scripts.custom.map((script, index) => ({
        // The descriptions can repeat each other or the names of the other items
        key: `custom.${index}`,
        name: script.description,
        run: () => runCustomScript(target, script),
        disabled: !canRunCustomScripts(target) && '(not installed)',
    }));
}
