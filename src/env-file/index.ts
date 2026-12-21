import { isDeepStrictEqual, parseEnv } from 'node:util';
import type { EnvVariable } from './env-file.interface.ts';

const VARIABLE_NAME = /^[A-Za-z_]\w*$/;
// The value is in quotes, possibly on several lines, or takes the rest of the line up to a comment
const VARIABLE =
    /^([ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)[ \t]*=)(?:[ \t]*(?:"(?:\\.|[^"\\])*"|'[^']*')(?=[ \t]*(?:#|$))|.*?(?=[ \t]+#|$))/gm;
const VARIABLE_START = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=/;
// Docker Compose and bash would change these characters without quotes. "${NAME}" is a reference to another variable
const NEEDS_QUOTES = /[\s#&|;<>()`"\\]|\$(?!\{)/;

export function isValidVariableName(name: unknown): boolean {
    return typeof name === 'string' && VARIABLE_NAME.test(name);
}

export function readVariables(text: string): Array<EnvVariable> {
    return Object.entries(parseEnv(text)).map(([name, value = '']) => ({ name, value, comments: findComments(text, name) }));
}

export function setVariable(text: string, name: string, value: string): string {
    if (!isValidVariableName(name)) {
        throw new Error(`"${name}" is not a valid variable name`);
    }

    const formatted = NEEDS_QUOTES.test(value) ? `'${value}'` : value;
    let found = false;
    let result = text.replace(VARIABLE, (variable: string, start: string, variableName: string) => {
        if (variableName !== name) {
            return variable;
        }
        found = true;
        return start + formatted;
    });
    if (!found) {
        result = `${text && text.replace(/\n?$/, '\n')}${name}=${formatted}\n`;
    }

    if (!isDeepStrictEqual({ ...parseEnv(result) }, { ...parseEnv(text), [name]: value })) {
        throw new Error(`Can't change ${name} without breaking the file, edit it by hand`);
    }
    return result;
}

function findComments(text: string, name: string): string {
    const lines = text.split(/\r?\n/);
    const above = lines.slice(
        0,
        lines.findLastIndex(line => VARIABLE_START.exec(line)?.[1] === name),
    );
    const firstComment = above.findLastIndex(line => !line.trim().startsWith('#')) + 1;
    return above
        .slice(firstComment)
        .map(line => line.trim().replace(/^#+\s?/, ''))
        .join('\n');
}
