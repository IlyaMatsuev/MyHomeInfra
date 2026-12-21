import { select } from '@inquirer/prompts';
import { isCancel } from '../common/errors.ts';

export interface MenuItem {
    name: string;
    /** Shown under the menu when the item is highlighted */
    description?: string;
    run: () => Promise<unknown>;
    /** The reason why the item can't be picked */
    disabled?: string | false;
    /** Keeps the cursor on an item whose name can change. The name by default */
    key?: string;
}

export interface Menu {
    message: string;
    items: Array<MenuItem>;
}

// Can't be a key of an item
const BACK = '\0back';

/**
 * Shows a menu until the user leaves it. "build" is called every time, so the menu is always up to date.
 * Errors and Ctrl+C inside an item return to the menu, Ctrl+C in the menu itself leaves it.
 */
export async function showMenu(build: () => Menu, backName = 'Back'): Promise<void> {
    let key: string | undefined;
    while (true) {
        const { message, items } = build();
        key = await pickItem(message, items, backName, key);
        const item = items.find(candidate => getKey(candidate) === key);
        if (!item) {
            return;
        }

        try {
            await item.run();
        } catch (error) {
            console.log(isCancel(error) ? '\nCancelled\n' : `\nError: ${(error as Error).message}\n`);
        }
    }
}

async function pickItem(message: string, items: Array<MenuItem>, backName: string, current?: string): Promise<string> {
    try {
        return await select({
            message,
            pageSize: 20,
            default: current,
            choices: [
                ...items.map(item => ({
                    name: item.name,
                    value: getKey(item),
                    description: item.description,
                    disabled: item.disabled || false,
                })),
                { name: backName, value: BACK },
            ],
        });
    } catch (error) {
        if (isCancel(error)) {
            return BACK;
        }
        throw error;
    }
}

function getKey({ name, key }: MenuItem): string {
    return key ?? name;
}
