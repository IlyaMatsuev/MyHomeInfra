import { initConfig } from './config/config.ts';
import { showMainMenu } from './menus/main.menu.ts';

try {
    // Reports a missing or incomplete config before showing anything
    initConfig();
    await showMainMenu();
} catch (error) {
    console.error(`Error: ${(error as Error).message}`);
    process.exitCode = 1;
}
