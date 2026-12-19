import { parseEnv } from 'node:util';

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const assignment = name => `^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=[ \\t]*`;

export const isEnvName = name => NAME.test(name);

/** Names, values and the comments above them, in the file's order. */
export function readVariables(text) {
  const values = parseEnv(text);
  const variables = new Map();
  let comment = [];
  for (const line of text.split(/\r?\n/)) {
    const name = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1];
    if (line.trim().startsWith('#')) {
      comment.push(line.trim().replace(/^#+\s?/, ''));
      continue;
    }
    // Lines of a multi-line value can look like variables, the parser knows better
    if (name && name in values) variables.set(name, { name, value: values[name], description: comment.join('\n') });
    comment = [];
  }
  return [...variables.values()];
}

function format(value) {
  if (/^[\w./:@,;+=%~-]*$/.test(value)) return value;
  // Docker Compose replaces "$" inside double quotes, but not inside single ones
  if (!value.includes("'")) return `'${value}'`;
  if (!/["$\\]/.test(value)) return `"${value}"`;
  throw new Error(`A value with a single quote can't also have ", $ or \\`);
}

/** Changes one variable and nothing else in the file, or adds it at the end. */
export function setVariable(text, name, value) {
  if (!isEnvName(name)) throw new Error(`"${name}" is not a valid variable name`);

  const pattern = new RegExp(`(${assignment(name)})("[^"]*"|'[^']*'|[^#\\r\\n]*?)(?=[ \\t]*(?:#|\\r?$))`, 'gm');
  // The last one wins when a variable is repeated
  const match = [...text.matchAll(pattern)].at(-1);
  let result;
  if (match) {
    const start = match.index + match[1].length;
    result = text.slice(0, start) + format(value) + text.slice(start + match[2].length);
  } else {
    result = `${text}${text && !text.endsWith('\n') ? '\n' : ''}${name}=${format(value)}\n`;
  }

  // Never save a file where something else changed
  const expected = JSON.stringify(Object.entries({ ...parseEnv(text), [name]: value }).sort());
  if (JSON.stringify(Object.entries(parseEnv(result)).sort()) !== expected) {
    throw new Error(`Can't change ${name} without breaking the file, edit it by hand`);
  }
  return result;
}
