import { initConfig } from '@config';
import { showMainMenu } from '@menu/main';

try {
    initConfig();
    await showMainMenu();
} catch (error) {
    console.error(String(error));
    process.exitCode = 1;
}
