const macroPositions = new WeakMap();

function isEscaped(source, index) {
  let backslashes = 0;
  for (let previous = index - 1; previous >= 0 && source[previous] === '\\'; previous--) {
    backslashes++;
  }
  return backslashes % 2 === 1;
}

function sourceMacro(parent, name, target, attributes) {
  const source = typeof parent.getSource === 'function' ? parent.getSource() : undefined;
  if (typeof source !== 'string') {
    return { boundary: true, literal: `${name}:${target}[${positionalLabel(attributes)}]` };
  }
  const positions = macroPositions.get(parent) ?? new Map();
  const start = positions.get(name) ?? 0;
  const needle = `${name}:${target}[`;
  let index = source.indexOf(needle, start);
  while (index >= 0 && isEscaped(source, index)) {
    index = source.indexOf(needle, index + needle.length);
  }
  if (index < 0) return { boundary: true, literal: `${name}:${target}[${positionalLabel(attributes)}]` };

  positions.set(name, index + needle.length);
  macroPositions.set(parent, positions);
  const previous = source[index - 1] ?? '';
  const boundary = !/[\w\\-]/.test(previous);

  let depth = 0;
  let escaped = false;
  for (let end = index + needle.length - 1; end < source.length; end++) {
    const char = source[end];
    if (escaped) escaped = false;
    else if (char === '\\') escaped = true;
    else if (char === '[') depth++;
    else if (char === ']' && --depth === 0) {
      return { boundary, literal: source.slice(index, end + 1) };
    }
  }
  return { boundary, literal: source.slice(index) };
}

function anchor(processor, parent, href, label) {
  return processor.createInline(parent, 'anchor', label, { type: 'link', target: href });
}

function registerMacro(registry, name, resolve) {
  registry.inlineMacro(name, function () {
    this.process((parent, target, attributes) => {
      const source = sourceMacro(parent, name, target, attributes);
      if (!source.boundary) {
        return this.createInline(parent, 'quoted', source.literal, { type: 'unquoted' });
      }
      const result = resolve(target, attributes, parent, this);
      return result ?? this.createInline(parent, 'quoted', source.literal, { type: 'unquoted' });
    });
  });
}

function positionalLabel(attributes) {
  return attributes.$positional?.[0] ?? '';
}

function javadocLink(target, label) {
  const match = /^((?:[\w.-]+:){0,2})([\w.$]+)(#[^\s\[]+)?$/.exec(target);
  if (!match) return undefined;
  const [, scope, name, fragment = ''] = match;
  const segments = scope.split(':').filter(Boolean);
  const id = segments.at(-1);
  const path = id ? `${segments[0] === 'component' ? 'component' : 'plugin'}/${id}/` : '';
  const parts = name.split('.');
  const classIndex = parts.findIndex((part) => !/^[a-z]/.test(part));
  const classPath = classIndex > 0
    ? `${parts.slice(0, classIndex).join('/')}/${parts.slice(classIndex).join('.')}.html`
    : id ? `${name}.html` : `byShortName/${name}`;
  const href = `https://javadoc.jenkins.io/${path}${classPath}${fragment.replaceAll('()', '--')}`;
  return [href, label || (id ? `${name} in ${id}` : name)];
}

export function registerAsciiDocExtensions(registry, { pluginLinks = true } = {}) {
  registerMacro(registry, 'jenkinsdoc', (target, attributes, parent, processor) => {
    const link = javadocLink(target, positionalLabel(attributes));
    if (!link) return undefined;
    const [href, label] = link;
    return anchor(processor, parent, href, label);
  });
  registerMacro(registry, 'jira', (target, attributes, parent, processor) => {
    if (!/^[A-Z][A-Z0-9]+-\d+$/.test(target)) return undefined;
    return anchor(processor, parent, `https://issues.jenkins.io/browse/${target}`, positionalLabel(attributes) || target);
  });
  registerMacro(registry, 'jep', (target, attributes, parent, processor) => {
    const match = /^(\d+)(#[^\s\[]+)?$/.exec(target);
    if (!match) return undefined;
    const [, id, fragment = ''] = match;
    return anchor(processor, parent,
      `https://github.com/jenkinsci/jep/blob/master/jep/${id}/README.adoc${fragment}`,
      positionalLabel(attributes) || `JEP-${id}`);
  });
  if (pluginLinks) {
    registerMacro(registry, 'plugin', (target, attributes, parent, processor) => {
      if (!/^[\w.-]+$/.test(target)) return undefined;
      return anchor(processor, parent, `https://plugins.jenkins.io/${target}/`, positionalLabel(attributes) || target);
    });
  }
  return registry;
}
