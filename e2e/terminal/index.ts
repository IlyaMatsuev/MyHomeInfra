import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import type { Terminal } from './terminal.interface.ts';

export const ENTER = '\r';
export const SPACE = ' ';

const DEFAULT_TIMEOUT = 60 * 1000;
const POLL_INTERVAL = 50;
// Node can't open a pseudo terminal itself, and Python is already installed for Ansible
const RUN_IN_PSEUDO_TERMINAL = 'import os, pty, sys; sys.exit(os.waitstatus_to_exitcode(pty.spawn(sys.argv[1:])))';

export function startInTerminal(command: Array<string>, env: NodeJS.ProcessEnv): Terminal {
    const child = spawn('python3', ['-c', RUN_IN_PSEUDO_TERMINAL, ...command], { env, stdio: ['pipe', 'pipe', 'inherit'] });
    let running = true;
    child.on('close', () => (running = false));
    let output = '';
    let unread = '';
    child.stdout.setEncoding('utf8').on('data', (text: string) => {
        output += text;
        unread += text;
    });

    async function waitUntil(isDone: () => boolean, description: string, timeout = DEFAULT_TIMEOUT): Promise<void> {
        const deadline = Date.now() + timeout;
        while (!isDone()) {
            if (!running || Date.now() > deadline) {
                stop();
                throw new Error(`Waited for ${description}, the output is:\n${readOutput()}`);
            }
            await sleep(POLL_INTERVAL);
        }
    }

    function stop(): void {
        child.kill();
    }

    function readOutput(): string {
        return stripVTControlCharacters(output);
    }

    return {
        stop,
        readOutput,
        waitFor: (text, timeout) =>
            waitUntil(
                () => {
                    const visible = stripVTControlCharacters(unread);
                    const index = visible.indexOf(text);
                    if (index >= 0) {
                        unread = visible.slice(index + text.length);
                    }
                    return index >= 0;
                },
                `"${text}"`,
                timeout,
            ),
        send: keys => {
            unread = '';
            child.stdin.write(keys);
        },
        waitForExit: async () => {
            await waitUntil(() => !running, 'the exit');
            return child.exitCode;
        },
    };
}
