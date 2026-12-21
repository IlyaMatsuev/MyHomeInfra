import { initConfig } from './config/index.ts';
import { showMainMenu } from './menu/index.ts';

try {
    initConfig();
    await showMainMenu();
} catch (error) {
    console.error(String(error));
    process.exitCode = 1;
}
