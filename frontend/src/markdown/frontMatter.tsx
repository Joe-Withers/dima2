/** A leading `---` block of `key: value` lines (YAML front matter), split from the markdown after it.
 * Indented and list lines continue the key above them. Anything else means it isn't front matter: the file just
 * opens with a horizontal rule, so it is left to render as markdown. */
export function splitFrontMatter(source: string): { fields: [string, string][]; body: string } {
  const text = source.replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n?---[ \t]*(?:\n|$)/.exec(text);
  if (!match) return { fields: [], body: source };
  const fields: [string, string][] = [];
  for (const line of match[1].split("\n")) {
    if (!line.trim()) continue;
    const field = /^([^\s:#][^:]*):(.*)$/.exec(line);
    if (field) fields.push([field[1].trim(), field[2].trim()]);
    else if (/^\s/.test(line) && fields.length) {
      const last = fields[fields.length - 1];
      const item = line.trim().replace(/^-\s*/, "");
      last[1] = last[1] ? `${last[1]}, ${item}` : item;
    } else return { fields: [], body: source };
  }
  return fields.length ? { fields, body: text.slice(match[0].length) } : { fields: [], body: source };
}

export function FrontMatter({ fields }: { fields: [string, string][] }) {
  if (fields.length === 0) return null;
  return (
    <table className="fm">
      <tbody>
        {fields.map(([k, v], i) => <tr key={i}><td>{k}</td><td>{v}</td></tr>)}
      </tbody>
    </table>
  );
}
