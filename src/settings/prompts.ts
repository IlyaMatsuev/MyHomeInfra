import { input, password } from '@inquirer/prompts';
import type { Setting } from './settings.interface.ts';

const REQUIRED_MESSAGE = 'This value is required';

/** Asks for a new value. Returns undefined when it stays the same. */
export async function askSetting(setting: Setting): Promise<string | undefined> {
    if (setting.description) {
        console.log(`\n${setting.description}`);
    }
    return setting.secret ? askSecret(setting) : askText(setting);
}

export function formatSetting({ value, secret, required }: Setting): string {
    if (!value) {
        return required ? '(missing)' : '(empty)';
    }
    return secret ? '****' : value.replace(/\s*\n\s*/g, ' ');
}

async function askSecret({ label, value, required }: Setting): Promise<string | undefined> {
    const answer = await password({
        message: value ? `${label} (leave empty to keep the current one)` : label,
        mask: '*',
        validate: text => Boolean(text || value || !required) || REQUIRED_MESSAGE,
    });
    return answer || undefined;
}

async function askText({ label, value, example, required }: Setting): Promise<string | undefined> {
    if (example && example !== value) {
        console.log(`Example: ${example}`);
    }
    const answer = await input({
        message: label,
        default: value,
        prefill: 'editable',
        validate: text => Boolean(text.trim() || !required) || REQUIRED_MESSAGE,
    });
    return answer === value ? undefined : answer;
}
