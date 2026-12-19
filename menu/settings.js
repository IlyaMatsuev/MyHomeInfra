import { input, password } from '@inquirer/prompts';
import { config } from './config.js';
import { readVariables, setVariable } from './env.js';
import { readFiles, writeFile } from './server.js';

/** Reads the variables of a service's settings or a dependency's configs. "target" is either of them. */
export function readSettings({ folder, files }) {
  const contents = readFiles(
    folder,
    files.flatMap(({ file, example }) => [file, example ?? file])
  );

  return files.map((definition, i) => {
    const [content, example] = [contents[i * 2], contents[i * 2 + 1]];
    const text = content ?? example ?? '';
    const current = new Map(readVariables(text).map(variable => [variable.name, variable]));
    const defaults = new Map(readVariables(example ?? '').map(variable => [variable.name, variable]));

    const definitions =
      definition.variables ??
      [...new Set([...current.keys(), ...defaults.keys(), ...definition.required])].map(name => ({
        name,
        label: name,
        required: definition.required.includes(name),
        secret: definition.secret.includes(name)
      }));

    return {
      folder,
      file: definition.file,
      exists: content !== null,
      text,
      variables: definitions.map(variable => ({
        ...variable,
        value: current.get(variable.name)?.value ?? '',
        example: defaults.get(variable.name)?.value ?? '',
        description: defaults.get(variable.name)?.description || current.get(variable.name)?.description || ''
      }))
    };
  });
}

export function saveVariable(settings, variable, value) {
  const text = setVariable(settings.text, variable.name, value);
  writeFile(settings.folder, settings.file, text);
  Object.assign(settings, { text, exists: true });
  variable.value = value;
}

export function showValue({ value, secret, required }) {
  if (!value) return required ? '(missing)' : '(empty)';
  return secret ? '****' : value.replace(/\s*\n\s*/g, ' ');
}

/** Asks for a new value. Returns undefined when it stays the same. */
export async function askVariable({ label, value, example, description, required, secret }) {
  if (description) console.log(`\n${description}`);

  if (secret) {
    const answer = await password({
      message: value ? `${label} (leave empty to keep the current one)` : label,
      mask: '*',
      validate: answer => Boolean(answer || value || !required) || 'This value is required'
    });
    return answer || undefined;
  }

  if (example && example !== value) console.log(`Example: ${example}`);
  const answer = await input({
    message: label,
    default: value,
    prefill: 'editable',
    validate: answer => Boolean(answer.trim() || !required) || 'This value is required'
  });
  return answer === value ? undefined : answer;
}

/**
 * Creates the missing files from their examples and asks for the missing required values.
 * Every answer is saved right away, so a cancelled install continues from the next one.
 */
export async function prepareSettings(target) {
  const { env } = config.repos.find(repo => repo.folder === target.folder);

  for (const settings of readSettings(target)) {
    if (!settings.exists) writeFile(settings.folder, settings.file, settings.text);

    for (const variable of settings.variables) {
      if (!variable.required || variable.value) continue;
      const value = env[variable.name] ?? (await askVariable(variable));
      saveVariable(settings, variable, value);
    }
  }
}
