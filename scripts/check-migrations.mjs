/**
 * Checks that every file in supabase/migrations/ only adds new things.
 *
 * New tables go into the same database as the live game, so a migration must not alter, drop,
 * delete, update or truncate anything it didn't create itself. CI runs this on every pull request:
 *
 *   node scripts/check-migrations.mjs [folder]
 *
 * What counts as "created here" is a plain CREATE in the same file. CREATE ... IF NOT EXISTS and
 * CREATE OR REPLACE don't count, because the thing may already exist. Three exceptions:
 * - ALTER TABLE is allowed on any featured_* table.
 * - conditions, the guess list, may receive new rows.
 * - The indexes in INDEXES_ON_LIVE_TABLES, each approved by name.
 *
 * It reads function bodies too. When it can't tell what a command would change, it fails.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TABLES_THAT_MAY_GET_ROWS = new Set(['conditions']);
const OUR_PREFIX = 'featured_';
/** Index name to table. An index changes no data, but it slows down saving, so each one is listed here. */
const INDEXES_ON_LIVE_TABLES = new Map([['idx_results_guess_count', 'game_results']]);

/** Splits SQL into words, symbols and strings, without comments. Function bodies are split as well. */
function tokenize(sql, line = 1) {
  const pattern =
    /(?<space>\s+|--[^\n]*)|(?<comment>\/\*)|(?<dollar>\$(?:[A-Za-z_]\w*)?\$)|(?<string>[eE]'(?:[^'\\]|\\[^]|'')*'|'(?:[^']|'')*')|"(?<quoted>(?:[^"]|"")*)"|(?<word>[A-Za-z_][\w$]*)|(?<other>[^])/y;
  const tokens = [];
  let position = 0;

  while (position < sql.length) {
    pattern.lastIndex = position;
    const { groups, 0: text } = pattern.exec(sql);
    let end = position + text.length;

    if (groups.comment) {
      // Comments can hold other comments.
      for (let depth = 1; depth > 0 && end < sql.length; ) {
        if (sql.startsWith('/*', end)) [depth, end] = [depth + 1, end + 2];
        else if (sql.startsWith('*/', end)) [depth, end] = [depth - 1, end + 2];
        else end++;
      }
    } else if (groups.dollar) {
      const close = sql.indexOf(text, end);
      const bodyEnd = close === -1 ? sql.length : close;
      // A body is its own list of commands, so it is cut off from the command around it.
      tokens.push({ type: 'string', text: '', line });
      tokens.push({ type: 'body', tokens: tokenize(sql.slice(end, bodyEnd), line) });
      end = Math.min(bodyEnd + text.length, sql.length);
    } else if (groups.string !== undefined) {
      const before = tokens.at(-1);
      const isBody = before?.type === 'word' && ['as', 'do'].includes(before.text);
      tokens.push({ type: 'string', text: '', line });
      if (isBody) tokens.push({ type: 'body', tokens: tokenize(text.slice(text.indexOf("'") + 1, -1).replaceAll("''", "'"), line) });
    } else if (groups.quoted !== undefined) {
      tokens.push({ type: 'name', text: groups.quoted.replaceAll('""', '"'), line });
    } else if (groups.word) {
      tokens.push({ type: 'word', text: text.toLowerCase(), line });
    } else if (groups.other) {
      tokens.push({ type: 'symbol', text, line });
    }

    line += sql.slice(position, end).split('\n').length - 1;
    position = end;
  }
  return tokens;
}

/** The commands in a file, each as a list of tokens. Those inside function bodies are listed too. */
function splitCommands(tokens) {
  const commands = [];
  let current = [];
  for (const token of tokens) {
    if (token.type === 'body') commands.push(...splitCommands(token.tokens));
    else if (token.type === 'symbol' && token.text === ';') {
      commands.push(current);
      current = [];
    } else current.push(token);
  }
  commands.push(current);
  return commands.filter((command) => command.length > 0);
}

/** Reads one command from left to right. */
class Reader {
  constructor(tokens, position) {
    this.tokens = tokens;
    this.position = position;
  }
  /** Is the next token this word or symbol? A name in double quotes is never a keyword. */
  at(...options) {
    const token = this.tokens[this.position];
    return token !== undefined && token.type !== 'name' && token.type !== 'string' && options.includes(token.text);
  }
  /** Skips these words if they come next, in this order. */
  skip(...words) {
    for (const word of words) if (this.at(word)) this.position++;
    return this;
  }
  /** Moves past the next one of these words, or to the end. */
  skipPast(...words) {
    while (this.position < this.tokens.length && !this.at(...words)) this.position++;
    this.position++;
    return this;
  }
  /** Reads a name such as conditions, public.conditions or auth.users. */
  name() {
    const parts = [];
    for (;;) {
      const token = this.tokens[this.position];
      if (token?.type !== 'word' && token?.type !== 'name') return null;
      parts.push(token.text);
      this.position++;
      if (!this.at('.')) break;
      this.position++;
    }
    if (parts[0] === 'public' && parts.length > 1) parts.shift();
    return parts.join('.');
  }
  /** Reads a, b(int), c until one of these words, or until the list stops. */
  names() {
    const names = [];
    do {
      this.skip(',').skip('only');
      names.push(this.name());
      if (this.at('(')) {
        for (let depth = 0; this.position < this.tokens.length; ) {
          if (this.at('(')) depth++;
          if (this.at(')')) depth--;
          this.position++;
          if (depth === 0) break;
        }
      }
      this.skip('*');
    } while (this.at(','));
    return names;
  }
}

const CREATE_MODIFIERS = ['or', 'replace', 'global', 'local', 'temp', 'temporary', 'unlogged', 'unique', 'recursive', 'constraint', 'foreign', 'materialized'];

/** Describes a CREATE command, or returns null for any other. */
function readCreate(command) {
  const reader = new Reader(command, 0);
  if (!reader.at('create')) return null;
  reader.position++;
  let replaces = false;
  while (reader.at(...CREATE_MODIFIERS)) {
    if (reader.at('replace')) replaces = true;
    reader.position++;
  }
  const kind = command[reader.position]?.text;
  reader.position++;
  reader.skip('concurrently');
  const mayExist = reader.at('if');
  reader.skip('if', 'not', 'exists');
  return { kind, replaces, mayExist, name: reader.at('on') ? null : reader.name(), reader };
}

/** Returns one message for each command in the file that could change something it didn't create. */
export function checkMigration(sql) {
  const commands = splitCommands(tokenize(sql));
  const problems = [];

  const created = new Set();
  for (const command of commands) {
    const create = readCreate(command);
    if (create?.name && !create.replaces && !create.mayExist) created.add(create.name);
  }

  const report = (token, message) => problems.push({ line: token.line, message });
  /** Reports the names this file didn't create. A name that can't be read counts as not created. */
  const require = (token, what, names, isAllowed = () => false) => {
    for (const name of names) {
      if (name !== null && (created.has(name) || isAllowed(name))) continue;
      report(token, `${what} ${name ?? '(something this check can’t read)'}, which this file doesn’t create`);
    }
  };

  for (const command of commands) {
    const first = command[0];
    const isGrant = first.type === 'word' && (first.text === 'grant' || first.text === 'revoke');
    const create = readCreate(command);

    if (isGrant) {
      // Role memberships have no ON. They aren't about tables.
      const reader = new Reader(command, 0).skipPast('on');
      if (reader.position < command.length) {
        if (reader.at('all', 'schema', 'database')) report(first, `${first.text.toUpperCase()} on a whole schema or database`);
        else {
          reader.skip('table').skip('function').skip('procedure').skip('routine').skip('sequence').skip('type');
          require(first, first.text.toUpperCase(), reader.names());
        }
      }
      continue;
    }

    if (create) {
      const { kind, replaces, name, reader } = create;
      if (replaces) require(first, 'CREATE OR REPLACE', [name], (n) => n.startsWith(OUR_PREFIX));
      if (kind === 'index' || kind === 'policy') {
        // A unique index can refuse rows, so it is never one of the approved ones
        const isApproved = (table) => kind === 'index' && command[1]?.text !== 'unique' && INDEXES_ON_LIVE_TABLES.get(name) === table;
        require(first, `CREATE ${kind.toUpperCase()} on`, [reader.skipPast('on').skip('only').name()], isApproved);
        continue;
      }
      if (kind === 'trigger') {
        // "before update or delete on <table>": the words between are events, not commands.
        require(first, 'CREATE TRIGGER on', [reader.skipPast('on').name()]);
        continue;
      }
      if (kind === 'rule') {
        require(first, 'CREATE RULE on', [reader.skipPast('to').name()]);
        continue;
      }
    }

    let isAlterOrDrop = false;
    for (let i = 0; i < command.length; i++) {
      const token = command[i];
      if (token.type !== 'word') continue;
      const before = command[i - 1]?.type === 'word' ? command[i - 1].text : '';
      const reader = new Reader(command, i + 1);
      const verb = token.text.toUpperCase();

      if (i > 0 && ['create', 'grant', 'revoke'].includes(token.text)) {
        report(token, `${verb} inside another command, which this check can’t read`);
      } else if (token.text === 'alter' || token.text === 'drop') {
        // A second one, such as "alter column" or "drop constraint", belongs to the same table.
        if (isAlterOrDrop) continue;
        isAlterOrDrop = true;
        const kind = reader.tokens[reader.position]?.text ?? '';
        reader.position++;
        if (reader.at('view')) reader.position++; // materialized view
        reader.skip('concurrently', 'if', 'exists', 'only');
        if (['policy', 'trigger', 'rule'].includes(kind)) {
          require(token, `${verb} ${kind.toUpperCase()} on`, [reader.skipPast('on').name()]);
        } else if (kind === 'default') {
          report(token, 'ALTER DEFAULT PRIVILEGES changes who can use every later table');
        } else {
          const names = token.text === 'drop' ? reader.names() : [reader.name()];
          const isOurTable = (n) => token.text === 'alter' && kind === 'table' && n.startsWith(OUR_PREFIX);
          require(token, `${verb} ${kind.toUpperCase()}`, names, isOurTable);
        }
      } else if (token.text === 'truncate') {
        require(token, verb, reader.skip('table').names());
      } else if (token.text === 'delete' || token.text === 'update') {
        const isForeignKeyRule = before === 'on' && reader.at('cascade', 'restrict', 'set', 'no');
        const isRowLock = token.text === 'update' && (before === 'for' || before === 'key');
        // ON CONFLICT DO UPDATE and MERGE change the table named by INSERT INTO or MERGE INTO.
        const target = command.findIndex((t, j) => j < i && t.type === 'word' && t.text === 'into' && ['insert', 'merge'].includes(command[j - 1]?.text));
        const isPartOfInsertOrMerge = target !== -1 && (before === 'do' || before === 'then');
        if (isForeignKeyRule || isRowLock) continue;
        if (isPartOfInsertOrMerge) require(token, `${verb} on`, [new Reader(command, target + 1).skip('only').name()]);
        else require(token, verb, [reader.skip('from').skip('only').name()]);
      } else if (token.text === 'into' && (before === 'insert' || before === 'merge')) {
        const mayGetRows = (n) => before === 'insert' && TABLES_THAT_MAY_GET_ROWS.has(n);
        require(token, `${before.toUpperCase()} INTO`, [reader.skip('only').name()], mayGetRows);
      } else if (token.text === 'copy' && i === 0) {
        require(token, verb, [reader.name()], (n) => TABLES_THAT_MAY_GET_ROWS.has(n));
      } else if (token.text === 'references') {
        require(token, 'A foreign key to', [reader.name()]);
      } else if (token.text === 'execute') {
        report(token, 'EXECUTE runs a command this check can’t read');
      }
    }
  }
  return problems.sort((a, b) => a.line - b.line);
}

function main(folder) {
  const files = fs.existsSync(folder)
    ? fs.readdirSync(folder, { recursive: true }).map(String).filter((file) => file.toLowerCase().endsWith('.sql')).sort()
    : [];
  let failed = false;
  for (const file of files) {
    const fullPath = path.join(folder, file);
    for (const { line, message } of checkMigration(fs.readFileSync(fullPath, 'utf8'))) {
      failed = true;
      console.error(`${fullPath}:${line}: ${message}`);
    }
  }
  if (failed) {
    console.error('\nMigrations run on the live database, so they may only add new things (FEATURED_PLAN.md §2.1).');
    process.exitCode = 1;
  } else {
    console.log(files.length > 0 ? `Checked ${files.length} migration file(s): they only add new things.` : `No migrations in ${folder} yet.`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv[2] ?? 'supabase/migrations');
}
