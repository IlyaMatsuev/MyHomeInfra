import { select } from '@inquirer/prompts';
import { isCancel, printMessage } from '@common';
import { PAGE_SIZE } from '@common/constants';
import type { Menu, MenuItem } from './menu.interface.ts';

const BACK = '\0back';

export async function showMenu(build: () => Menu, backName = 'Back'): Promise<void> {
    let key: string | undefined;
    while (true) {
        // Built again every time, so the menu is always up to date
        const { message, items } = build();
        key = await pickItem(message, items, backName, key);
        const item = items.find(candidate => getKey(candidate) === key);
        if (!item) {
            return;
        }

        try {
            await item.run();
        } catch (error) {
            printMessage(isCancel(error) ? 'Cancelled' : String(error));
        }
    }
}

async function pickItem(message: string, items: Array<MenuItem>, backName: string, current?: string): Promise<string> {
    try {
        return await select({
            message,
            pageSize: PAGE_SIZE,
            default: current,
            choices: [...items.map(item => ({ ...item, value: getKey(item) })), { name: backName, value: BACK }],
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
