import { password } from '@inquirer/prompts';
import { initConfig } from '../config/config.ts';
import { runSsh } from './ssh.ts';

let sudoPassword: string | undefined;

/** Asks for the sudo password once per session. It's empty for a server where sudo doesn't need one. */
export async function getSudoPassword(): Promise<string> {
    while (sudoPassword === undefined) {
        const answer = await password({ message: `sudo password on ${initConfig().host}`, mask: '*' });
        if (runSsh("sudo -k -S -p '' true", `${answer}\n`).status === 0) {
            sudoPassword = answer;
        } else {
            console.log("The server didn't accept it, try again");
        }
    }
    return sudoPassword;
}
