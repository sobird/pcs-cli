import { Command } from 'commander';

import { generateZshCompletion } from '../utils/completion';

export const completionCommand = new Command('completion')
  .description('generate shell completion script')
  .argument('[shell]', 'shell type', 'zsh')
  .action((shell, options, command) => {
    if (shell !== 'zsh') {
      throw new Error(`Unsupported shell: ${shell}. Only zsh is supported.`);
    }

    console.log(generateZshCompletion(command.parent ?? command));
  });
