/* eslint-disable no-template-curly-in-string -- .env files use the same syntax for references */
import { parseEnv } from 'node:util';
import type { EnvVariable } from './settings.interface.ts';

interface Assignment {
    name: string;
    value: string;
    /** Position right after "=" and the end of the value. A space between them is replaced too: bash would run "A= x" as a command */
    start: number;
    end: number;
}

// Like in Docker Compose and bash, "#" starts a comment only after a space
const VALUE = [
    String.raw`(?<=[ \t])(?=#)`,
    String.raw`"(?:\\[\s\S]|[^"\\])*"(?=[ \t]*(?:#.*)?\r?$)`,
    String.raw`'[^']*'(?=[ \t]*(?:#.*)?\r?$)`,
    String.raw`[^\r\n]*?(?=[ \t]+#|[ \t]*\r?$)`,
].join('|');
const ASSIGNMENT = new RegExp(String.raw`^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=([ \t]*)(${VALUE})`, 'gm');
const REFERENCE = /\$\{[^}]*\}|\$[A-Za-z_][A-Za-z0-9_]*/g;

export function isVariableName(name: unknown): boolean {
    return typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

/** Reads the variables of a .env file in its order. The last one wins when a variable is repeated. */
export function readVariables(text: string): Array<EnvVariable> {
    const variables = new Map<string, EnvVariable>();
    for (const { name, value, start } of findAssignments(text)) {
        variables.set(name, { name, value, description: findComments(text, start) });
    }
    return [...variables.values()];
}

/** Changes one variable and nothing else in the file, or adds it at the end. */
export function setVariable(text: string, name: string, value: string): string {
    if (!isVariableName(name)) {
        throw new Error(`"${name}" is not a valid variable name`);
    }

    const current = findAssignments(text).findLast(assignment => assignment.name === name);
    const result = current
        ? replaceValue(text, current, formatValue(value, current.value))
        : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${name}=${formatValue(value)}\n`;

    // Never save a file where something else changed, or where Node.js would read another value
    const expected = { ...readValues(text), [name]: value };
    if (serialize(readValues(result)) !== serialize(expected) || parseEnv(result)[name] !== value) {
        throw new Error(`Can't change ${name} without breaking the file, edit it by hand`);
    }
    return result;
}

function findAssignments(text: string): Array<Assignment> {
    return [...text.matchAll(ASSIGNMENT)].map(match => {
        const [line, name = '', space = '', raw = ''] = match;
        const end = match.index + line.length;
        const isQuoted = /^(["'])[\s\S]*\1$/.test(raw) && raw.length > 1;
        return { name, value: isQuoted ? raw.slice(1, -1) : raw, start: end - raw.length - space.length, end };
    });
}

/** The comment lines right above the line at the position */
function findComments(text: string, position: number): string {
    const lines = text.slice(0, position).split(/\r?\n/).slice(0, -1);
    const firstComment = lines.findLastIndex(line => !line.trim().startsWith('#')) + 1;
    return lines
        .slice(firstComment)
        .map(line => line.trim().replace(/^#+\s?/, ''))
        .join('\n');
}

function replaceValue(text: string, { start, end }: Assignment, value: string): string {
    const rest = text.slice(end);
    return text.slice(0, start) + value + (rest.startsWith('#') ? ' ' : '') + rest;
}

/** Quotes the value so that Docker Compose and bash read exactly what was typed, except for references that were already there. */
function formatValue(value: string, current = ''): string {
    if (/^[\w./:@,+=%-]*$/.test(value)) {
        return value;
    }
    if (keepsReferences(value, current)) {
        if (/["`\\]/.test(value)) {
            throw new Error('A value with a reference like ${NAME} can\'t also have ", ` or \\');
        }
        return `"${value}"`;
    }
    // Nothing is replaced inside single quotes
    if (!value.includes("'")) {
        return `'${value}'`;
    }
    if (/["$`\\]/.test(value)) {
        throw new Error(`A value with a single quote can't also have ", $, \` or \\`);
    }
    return `"${value}"`;
}

/** True when the value has references to other variables, e.g. ${HOME}, and all of them were in the current value. */
function keepsReferences(value: string, current: string): boolean {
    const references = value.match(REFERENCE) ?? [];
    const known: Array<string> = current.match(REFERENCE) ?? [];
    return references.length > 0 && references.every(reference => known.includes(reference)) && !value.replace(REFERENCE, '').includes('$');
}

function readValues(text: string): Record<string, string> {
    return Object.fromEntries(readVariables(text).map(({ name, value }) => [name, value]));
}

function serialize(values: Record<string, string>): string {
    return JSON.stringify(Object.entries(values).sort());
}
