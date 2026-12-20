import { describe, expect, it } from 'bun:test';
import { Command } from 'commander';

import { generateZshCompletion } from './completion';

describe('generateZshCompletion', () => {
  it('generates completion for commands and options', () => {
    const program = new Command('pcs');
    program
      .command('list')
      .alias('ll')
      .description('list directory contents')
      .argument('[path]', 'path')
      .option('-t --token <token>', 'access token');
    program
      .command('upload')
      .description('upload local file')
      .option('-b --bytes <number>', 'split upload bytes size');

    const script = generateZshCompletion(program);

    expect(script).toContain('#compdef pcs');
    expect(script).toContain('\'list[list directory contents]\'');
    expect(script).toContain('\'upload[upload local file]\'');
    expect(script).toContain('{-t,--token}[access token]:token:');
    expect(script).toContain('{-b,--bytes}[split upload bytes size]:number:');
    expect(script).toContain('compdef _pcs_root_completion pcs');
  });
});
