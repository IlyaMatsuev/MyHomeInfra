import { initConfig } from './config/index.ts';
import { showMainMenu } from './menu/main/index.ts';

try {
    initConfig();
    await showMainMenu();
} catch (error) {
    console.error(String(error));
    process.exitCode = 1;
}
