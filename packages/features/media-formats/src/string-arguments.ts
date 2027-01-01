/** Which of a tool's arguments can take the link to a file. */
import type { ToolSchema } from '@tai42/api-client';
import { type JsonSchema, resolveRef } from '@tai42/studio-sdk';

/** Whether `declared` takes any string, `null` beside it or not: one with fixed values does not. */
function takesAnyString(declared: JsonSchema, root: JsonSchema): boolean {
  const schema = resolveRef(declared, root);
  if ('enum' in schema || 'const' in schema) return false;
  const options = [schema.anyOf, schema.oneOf].find(
    (each) => each !== undefined && each.length > 0,
  );
  if (options !== undefined) {
    const stated = options.filter(({ type }) => type !== 'null');
    return stated.length > 0 && stated.every((option) => takesAnyString(option, root));
  }
  const types = [schema.type ?? []].flat().filter((type) => type !== 'null');
  return types.length > 0 && types.every((type) => type === 'string');
}

/** The names of the tool's arguments that take any string, in the order it declares them. */
export function stringArguments({ input }: ToolSchema): string[] {
  const root = input as JsonSchema;
  return Object.entries(root.properties ?? {})
    .filter(([, declared]) => takesAnyString(declared, root))
    .map(([name]) => name);
}
