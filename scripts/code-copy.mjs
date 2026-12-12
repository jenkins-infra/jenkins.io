export function codeCopyText(text, consoleExample) {
  if (!consoleExample || !text.startsWith('$ ')) return text;

  // Keep the legacy console behavior: copy commands, not prompts or command output.
  const commands = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('$ ')) continue;
    let command = lines[i].slice(2);
    while (command.endsWith('\\') && i + 1 < lines.length && !lines[i + 1].startsWith('$ ')) {
      command = command.slice(0, -1) + lines[++i].trimStart();
    }
    if (command.trim()) commands.push(command.trimEnd());
  }
  return commands.length ? commands.join(' && ') : text;
}

export function enableCodeCopy(root, clipboard) {
  if (!root || !clipboard?.writeText) return;

  const document = root.ownerDocument;
  for (const pre of root.querySelectorAll('pre')) {
    const code = pre.querySelector('code');
    const consoleExample = code?.dataset.lang === 'console' || code?.classList.contains('language-console')
      || (!code && pre.closest('.literalblock'));
    const toolbar = document.createElement('div');
    toolbar.className = 'code-copy-toolbar';

    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Copy';
    button.setAttribute('aria-label', 'Copy code to clipboard');

    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    toolbar.append(status, button);
    pre.before(toolbar);

    let reset;
    button.addEventListener('click', async () => {
      clearTimeout(reset);
      status.textContent = '';
      try {
        await clipboard.writeText(codeCopyText((code ?? pre).innerText, consoleExample));
        status.textContent = 'Copied!';
        reset = setTimeout(() => { status.textContent = ''; }, 2000);
      } catch {
        status.textContent = 'Could not copy. Select and copy the code manually.';
      }
    });
  }
}
