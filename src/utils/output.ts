export interface JsonCommand {
  optsWithGlobals: () => object;
}

export function isJsonMode(command: JsonCommand): boolean {
  const options = command.optsWithGlobals();
  return 'json' in options && options.json === true;
}

export function printJson(data: unknown): void {
  console.log(JSON.stringify(data, null, 2));
}
