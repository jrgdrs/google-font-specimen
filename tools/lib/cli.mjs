// Minimal argv helper: "--flag value" pairs plus positional arguments.

export function parseFlags(argv) {
  const flags = new Map();
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) {
      positional.push(argv[i]);
      continue;
    }
    const next = argv[i + 1];
    flags.set(argv[i].slice(2), next === undefined || next.startsWith('--') ? true : argv[++i]);
  }
  return { positional, flags };
}
