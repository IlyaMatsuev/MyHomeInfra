import { isCancel } from '@common';
import { initConfig } from '@config';
import { showMainMenu } from '@menu/main';
import { createConfig, installPackages } from '@setup';

try {
    await installPackages();
    await createConfig();
    initConfig();
    await showMainMenu();
} catch (error) {
    console.error(isCancel(error) ? 'Cancelled' : String(error));
    process.exitCode = 1;
}
