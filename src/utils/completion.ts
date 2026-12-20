import type { CommandUnknownOpts } from 'commander';

function escapeDoubleQuoted(text: string): string {
  return text
    .replace(/\\/gu, '\\\\')
    .replace(/"/gu, '\\"')
    .replace(/\[/gu, '\\[')
    .replace(/\]/gu, '\\]');
}

function escapeSingleQuoted(text: string): string {
  return text
    .replace(/\\/gu, '\\\\')
    .replace(/'/gu, '\'\\\'')
    .replace(/\[/gu, '\\[')
    .replace(/\]/gu, '\\]');
}

function generateZshArgs(cmd: CommandUnknownOpts): string {
  return cmd.options
    .map((opt) => {
      const flags = opt.flags.split(/[ ,|]+/u).filter(Boolean);
      const longName = flags.find(f => f.startsWith('--'));
      const short = flags.find(f => f.startsWith('-') && !f.startsWith('--'));
      const name = longName ?? flags[0];
      const argMatch = (/([<[])([^>\]]+)[>\]]/u).exec(opt.flags);
      let argSpec = '';
      if (argMatch !== null) {
        argSpec = argMatch[1] === '<' ? `:${argMatch[2]}:` : `::${argMatch[2]}::`;
      }
      const desc = escapeDoubleQuoted(opt.description);
      let spec = `${name}[${desc}]${argSpec}`;
      if (short !== undefined) {
        spec = `{${short},${name}}[${desc}]${argSpec}`;
      }
      return `"${spec}"`;
    })
    .join(' \\\n    ');
}

function generateZshSubcmdList(cmd: CommandUnknownOpts): string {
  const list = cmd.commands
    .map((c) => {
      const desc = escapeSingleQuoted(c.description());
      return `'${c.name()}[${desc}]'`;
    })
    .join(' ');
  return `"1: :_values 'command' ${list}"`;
}

function buildArgumentsBlock(args: string, subcmdList?: string, subcommandsBlock?: string): string {
  if (subcmdList === undefined) {
    if (args === '') {
      return '_arguments -C';
    }
    return `_arguments -C \\\n    ${args}`;
  }

  const lines = [args, subcmdList, '"*::arg:->args"'].filter(line => line !== '');
  return `_arguments -C \\\n    ${lines.join(' \\\n    ')}${subcommandsBlock ?? ''}`;
}

function generateZshSubcommands(program: CommandUnknownOpts, prefix: string): string {
  let script = '';
  for (const cmd of program.commands) {
    const cmdName = cmd.name();
    const funcName = `_${prefix}_${cmdName.replace(/-/gu, '_')}`;

    // Recurse first
    script += generateZshSubcommands(cmd, `${prefix}_${cmdName.replace(/-/gu, '_')}`);

    const args = generateZshArgs(cmd);
    const subCommands = cmd.commands;
    if (subCommands.length > 0) {
      const caseBlock = `
  case $state in
    (args)
      case $line[1] in
        ${subCommands.map(sub => `(${sub.name()}) ${funcName}_${sub.name().replace(/-/gu, '_')} ;;`).join('\n        ')}
      esac
      ;;
  esac`;
      script += `
${funcName}() {
  ${buildArgumentsBlock(args, generateZshSubcmdList(cmd), caseBlock)}
}
`;
    } else {
      script += `
${funcName}() {
  ${buildArgumentsBlock(args)}
}
`;
    }
  }
  return script;
}

export function generateZshCompletion(program: CommandUnknownOpts): string {
  const rootCmd = program.name();
  const rootArgs = generateZshArgs(program);
  const caseBlock = program.commands.length > 0
    ? `
  case $state in
    (args)
      case $line[1] in
        ${program.commands.map(cmd => `(${cmd.name()}) _${rootCmd}_${cmd.name().replace(/-/gu, '_')} ;;`).join('\n        ')}
      esac
      ;;
  esac`
    : '';

  return `#compdef ${rootCmd}

_${rootCmd}_root_completion() {
  local -a commands
  local -a options

  ${buildArgumentsBlock(rootArgs, generateZshSubcmdList(program), caseBlock)}
}

${generateZshSubcommands(program, rootCmd)}

compdef _${rootCmd}_root_completion ${rootCmd}
`;
}
