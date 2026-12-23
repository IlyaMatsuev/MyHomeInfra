import { isDeepStrictEqual } from 'node:util';
import * as yaml from 'yaml';
import { readCommentsAbove } from '@common';
import type { ChangeOptions, YamlLocation, YamlValue } from './yaml-file.interface.ts';

// Long IDs would lose their last digits as numbers
const PARSE_OPTIONS = { intAsBigInt: true, logLevel: 'error' } as const;
// Long lines stay on one line
const PRINT_OPTIONS = { lineWidth: 0 };
// The same text can have other values in them, like 0777 or "yes". Most of the apps support 1.1
const YAML_VERSIONS = ['1.1', '1.2'] as const;

export function isYamlFile(path: string): boolean {
    return /\.ya?ml$/.test(path);
}

export function isValidPath(path: unknown): boolean {
    return typeof path === 'string' && path.split('.').every(Boolean);
}

export function readValue(text: string, path: string): YamlValue {
    const { node, position } = locate(parseDocument(text), path);
    return {
        value: formatNode(node, text),
        comments: position === undefined ? '' : readCommentsAbove(text.slice(0, position)),
    };
}

export function setValue(text: string, path: string, value: string, { example = '', list = false }: ChangeOptions = {}): string {
    const document = parseDocument(text);
    const { keys, node: current } = locate(document, path);
    if (!isNull(current) && !(list ? isSimpleList(current) : yaml.isScalar(current))) {
        throw new Error(`${path} is not a ${list ? 'simple list' : 'single value'}, edit it by hand`);
    }

    const sample = isEmpty(current) ? locate(parseDocument(example), path).node : current;
    const items = splitList(value);
    const source = list ? items.map(item => toItemSource(item, current, sample, text)) : toSource(value, sample);
    const changes = Array.isArray(source)
        ? [() => rewrite(document, keys, createList(document, current, items, source))]
        : // Tried first, since the package can also change how the other values are written
          [() => replaceScalar(text, current, source), () => rewrite(document, keys, parseDocument(source).contents)];

    for (const change of changes) {
        const changed = tryChange(text, change, keys, source);
        if (changed !== undefined) {
            return changed;
        }
    }
    throw new Error(`Can't change ${path} without changing other values, edit it by hand`);
}

function parseDocument(text: string): yaml.Document {
    const document = yaml.parseDocument(text, PARSE_OPTIONS);
    const [error] = document.errors;
    if (error) {
        // Its message has a part of the file, which can be a secret
        throw new Error(`not valid YAML, see the line ${error.linePos?.[0].line}`);
    }
    return document as yaml.Document;
}

function locate(document: yaml.Document, path: string): YamlLocation {
    const location: YamlLocation = { keys: [], node: document.contents };
    for (const name of path.split('.')) {
        const parent = location.node;
        if (yaml.isMap(parent)) {
            const pair = parent.items.find(({ key }) => yaml.isScalar(key) && String(key.value) === name);
            const key = yaml.isScalar(pair?.key) ? pair.key : undefined;
            location.keys.push(key ? key.value : name);
            location.node = pair?.value;
            location.position = key?.range?.[0];
        } else {
            // As text, a missing list would be created as an object with the key "0"
            const key = /^\d+$/.test(name) ? Number(name) : name;
            const item = yaml.isSeq(parent) && typeof key === 'number' ? parent.items[key] : undefined;
            location.keys.push(key);
            location.node = item;
            location.position = yaml.isNode(item) ? item.range?.[0] : undefined;
        }
    }
    return location;
}

function isNull(node: unknown): boolean {
    return node === undefined || node === null || (yaml.isScalar(node) && node.value === null);
}

function isEmpty(node: unknown): boolean {
    return isNull(node) || (yaml.isCollection(node) && !node.items.length);
}

function isSimpleList(node: unknown): boolean {
    return yaml.isSeq(node) && node.items.every(item => yaml.isScalar(item) && !String(item.value).includes(','));
}

function formatNode(node: unknown, text: string): string {
    if (isNull(node)) {
        return '';
    }
    if (yaml.isScalar(node)) {
        return typeof node.value === 'string' ? node.value : (node.source ?? String(node.value));
    }
    if (yaml.isSeq(node) && node.items.every(yaml.isScalar)) {
        return node.items.map(item => formatNode(item, text)).join(', ');
    }
    return readSource(node, text);
}

function readSource(node: unknown, text: string): string {
    return yaml.isNode(node) && node.range ? text.slice(node.range[0], node.range[1]).trim() : '';
}

function findItem(list: unknown, value: string): yaml.Node | undefined {
    return yaml.isSeq<yaml.Node>(list) ? list.items.find(item => formatNode(item, '') === value) : undefined;
}

function splitList(value: string): Array<string> {
    return value
        .split(',')
        .map(item => item.trim())
        .filter(Boolean);
}

// Returns the value as it's written in YAML, with the type of the sample
function toSource(value: string, sample: unknown): string {
    const sampleValue = yaml.isScalar(sample) ? sample.value : null;
    if (typeof sampleValue !== 'string') {
        const text = value.trim();
        if (!text) {
            return 'null';
        }
        const parsed = parsePlain(text);
        const isNumber = typeof parsed === 'number' || typeof parsed === 'bigint';
        if (typeof sampleValue === 'number' || typeof sampleValue === 'bigint') {
            return check(isNumber, text, 'a number');
        }
        if (typeof sampleValue === 'boolean') {
            return check(typeof parsed === 'boolean', text, 'true or false');
        }
        // A token like 0123 or 12e34 would lose characters as a number
        if (typeof parsed === 'boolean' || (isNumber && String(parsed) === text)) {
            return text;
        }
    }

    const scalar = new yaml.Scalar(value);
    if (yaml.isScalar(sample) && (sample.type === 'QUOTE_DOUBLE' || sample.type === 'QUOTE_SINGLE')) {
        scalar.type = sample.type;
    }
    // "compat" also quotes what YAML 1.1 reads as another type, like "no"
    return new yaml.Document(scalar, { compat: 'yaml-1.1' }).toString(PRINT_OPTIONS).trimEnd();
}

function toItemSource(value: string, current: unknown, sample: unknown, text: string): string {
    const item = findItem(current, value);
    return item ? readSource(item, text) : toSource(value, yaml.isSeq(sample) ? sample.items[0] : undefined);
}

function parsePlain(text: string): unknown {
    const node = yaml.parseDocument(text, PARSE_OPTIONS).contents;
    return yaml.isScalar(node) && node.source === text ? node.value : undefined;
}

function check(isValid: boolean, text: string, type: string): string {
    if (!isValid) {
        throw new Error(`This value has to be ${type}`);
    }
    return text;
}

function createList(document: yaml.Document, current: unknown, items: Array<string>, sources: Array<string>): yaml.YAMLSeq {
    const list = yaml.isSeq(current) ? current : (document.createNode([]) as yaml.YAMLSeq);
    // The items that stay keep their comments and quotes
    list.items = items.map((item, index) => findItem(current, item) ?? parseDocument(sources[index] ?? '').contents);
    return list;
}

function rewrite(document: yaml.Document, keys: Array<unknown>, node: unknown): string {
    // An empty parent ("github:") can't be filled by the package, so it's replaced
    const isMissing = (_: unknown, index: number) => isEmpty(document.getIn(keys.slice(0, index + 1), true));
    const depth = keys.findIndex(isMissing) + 1 || keys.length;
    const nested = keys.slice(depth).reduceRight((inner, key) => setPlain(undefined, [key], inner), node);
    document.setIn(keys.slice(0, depth), document.createNode(nested));
    return document.toString(PRINT_OPTIONS);
}

function replaceScalar(text: string, node: unknown, source: string): string | undefined {
    if (!yaml.isScalar(node) || !node.range) {
        return undefined;
    }
    const before = text.slice(0, node.range[0]);
    const after = text.slice(node.range[1]);
    return before + (before.endsWith(':') ? ' ' : '') + source + (after.startsWith('#') ? ' ' : '') + after;
}

// Returns the changed text, or nothing when it's broken or when something else has changed in it
function tryChange(
    text: string,
    change: () => string | undefined,
    keys: Array<unknown>,
    source: string | Array<string>,
): string | undefined {
    try {
        const changed = change();
        const isSafe = YAML_VERSIONS.every(version => {
            const read = (content: string): unknown => yaml.parse(content, { ...PARSE_OPTIONS, version });
            const value = Array.isArray(source) ? source.map(read) : read(source);
            return changed !== undefined && isDeepStrictEqual(read(changed), setPlain(read(text), keys, value));
        });
        return isSafe ? changed : undefined;
    } catch {
        return undefined;
    }
}

function setPlain(parent: unknown, [key, ...rest]: Array<unknown>, value: unknown): unknown {
    if (key === undefined) {
        return value;
    }
    const isList = Array.isArray(parent) || (!parent && typeof key === 'number');
    const copy = Object.assign(isList ? [] : {}, parent) as Record<string, unknown>;
    copy[String(key)] = setPlain(copy[String(key)], rest, value);
    return copy;
}
