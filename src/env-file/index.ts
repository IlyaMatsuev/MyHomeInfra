import { isDeepStrictEqual, parseEnv } from 'node:util';
import type { EnvVariable } from '../setting/setting.interface.ts';

export function isVariableName(name: unknown): boolean {
    return typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

export function readVariables(text: string): Array<EnvVariable> {
    return Object.entries(parseEnv(text)).map(([name, value = '']) => ({ name, value, description: findComments(text, name) }));
}

/** Changes one variable and nothing else in the file, or adds it at the end. */
export function setVariable(text: string, name: string, value: string): string {
    if (!isVariableName(name)) {
        throw new Error(`"${name}" is not a valid variable name`);
    }

    const formatted = formatValue(value);
    // The whole value: in quotes, possibly on several lines, or the rest of the line up to a comment
    const existing = new RegExp(
        `^([ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=)(?:[ \\t]*(?:"(?:\\\\.|[^"\\\\])*"|'[^']*')(?=[ \\t]*(?:#|$))|.*?(?=[ \\t]+#|$))`,
        'gm',
    );
    const result =
        text.search(existing) >= 0
            ? text.replace(existing, (_, start: string) => start + formatted)
            : `${text && text.replace(/\n?$/, '\n')}${name}=${formatted}\n`;

    // Never save a file where something else changed
    if (!isDeepStrictEqual({ ...parseEnv(result) }, { ...parseEnv(text), [name]: value })) {
        throw new Error(`Can't change ${name} without breaking the file, edit it by hand`);
    }
    return result;
}

function findComments(text: string, name: string): string {
    const lines = text.split(/\r?\n/);
    const assignment = new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`);
    const above = lines.slice(
        0,
        lines.findLastIndex(line => assignment.test(line)),
    );
    const firstComment = above.findLastIndex(line => !line.trim().startsWith('#')) + 1;
    return above
        .slice(firstComment)
        .map(line => line.trim().replace(/^#+\s?/, ''))
        .join('\n');
}

function formatValue(value: string): string {
    // Docker Compose and bash would change these characters without quotes. "${NAME}" is a reference to another variable
    return /[\s#&|;<>()`"\\]|\$(?!\{)/.test(value) ? `'${value}'` : value;
}
