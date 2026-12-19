import { parseEnv } from 'node:util';
import type { EnvVariable } from './settings.interface.ts';

export function isVariableName(name: string): boolean {
    return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

/** Reads the variables of a .env file in its order. */
export function readVariables(text: string): Array<EnvVariable> {
    const values = parseEnv(text);
    const variables = new Map<string, EnvVariable>();
    let comments: Array<string> = [];

    for (const line of text.split(/\r?\n/)) {
        if (line.trim().startsWith('#')) {
            comments.push(line.trim().replace(/^#+\s?/, ''));
            continue;
        }

        const name = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1];
        const value = name && values[name];
        // Lines of a multi-line value can look like variables, the parser knows better
        if (name && value !== undefined) {
            variables.set(name, { name, value, description: comments.join('\n') });
        }
        comments = [];
    }
    return [...variables.values()];
}

/** Changes one variable and nothing else in the file, or adds it at the end. */
export function setVariable(text: string, name: string, value: string): string {
    if (!isVariableName(name)) {
        throw new Error(`"${name}" is not a valid variable name`);
    }

    const result = replaceValue(text, name, formatValue(value));

    // Never save a file where something else changed
    const expected = { ...parseEnv(text), [name]: value };
    if (serialize(parseEnv(result)) !== serialize(expected)) {
        throw new Error(`Can't change ${name} without breaking the file, edit it by hand`);
    }
    return result;
}

function replaceValue(text: string, name: string, value: string): string {
    const assignment = `^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=[ \\t]*`;
    const currentValue = `"[^"]*"|'[^']*'|[^#\\r\\n]*?`;
    const lineEnd = '(?=[ \\t]*(?:#|\\r?$))';
    const matches = [...text.matchAll(new RegExp(`(?<assignment>${assignment})(?:${currentValue})${lineEnd}`, 'gm'))];

    // The last one wins when a variable is repeated
    const match = matches.at(-1);
    if (!match) {
        const newLine = text && !text.endsWith('\n') ? '\n' : '';
        return `${text}${newLine}${name}=${value}\n`;
    }
    return text.slice(0, match.index) + match.groups?.assignment + value + text.slice(match.index + match[0].length);
}

function formatValue(value: string): string {
    if (/^[\w./:@,;+=%~-]*$/.test(value)) {
        return value;
    }
    // Docker Compose replaces "$" inside double quotes, but not inside single ones
    if (!value.includes("'")) {
        return `'${value}'`;
    }
    if (!/["$\\]/.test(value)) {
        return `"${value}"`;
    }
    throw new Error(`A value with a single quote can't also have ", $ or \\`);
}

function serialize(values: NodeJS.Dict<string>): string {
    return JSON.stringify(Object.entries(values).sort());
}
