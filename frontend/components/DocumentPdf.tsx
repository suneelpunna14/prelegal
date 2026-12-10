import { Document, Font, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Token, Tokens } from "marked";
import { markdown } from "@/lib/markdown";
import type { ReactNode } from "react";

const FONT_FAMILY = "Noto Serif";

/**
 * Registers the embedded serif font used throughout the PDF. The PDF standard
 * fonts (Times etc.) only cover Western European characters, so names such as
 * "Łukasz Żółć" or "Иван Петров" would be garbled without it.
 *
 * `fontDir` is where the TTF files live: a URL path in the browser ("/fonts", the
 * app's `public/fonts`), or a file system directory when rendering in Node.
 */
export function registerPdfFonts(fontDir: string) {
  Font.register({
    family: FONT_FAMILY,
    fonts: [
      { src: `${fontDir}/NotoSerif-Regular.ttf` },
      { src: `${fontDir}/NotoSerif-Bold.ttf`, fontWeight: "bold" },
      { src: `${fontDir}/NotoSerif-Italic.ttf`, fontStyle: "italic" },
    ],
  });
}

/**
 * Renders a filled-in agreement (cover page, then standard terms on a new page) as
 * a PDF document. The Markdown is tokenized with the same parser as the on-screen
 * preview (lib/markdown.ts) and each token is mapped to a react-pdf primitive,
 * covering what the Common Paper templates use: headings, paragraphs, ordered and
 * task lists, tables, emphasis, links, `<label>` hints and field-name spans.
 */
export function DocumentPdf({ title, coverPage, standardTerms }: { title: string; coverPage: string; standardTerms: string }) {
  return (
    <Document title={title} creator="Prelegal">
      {[coverPage, standardTerms].map((text, i) => (
        <Page key={i} size="LETTER" style={styles.page}>
          {markdown.lexer(text).map((token, j) => (
            <Block key={j} token={token} />
          ))}
        </Page>
      ))}
    </Document>
  );
}

function Block({ token }: { token: Token }): ReactNode {
  switch (token.type) {
    case "heading": {
      const { depth, tokens } = token as Tokens.Heading;
      return <Text style={depth === 1 ? styles.h1 : depth === 2 ? styles.h2 : styles.h3}>{renderInline(tokens)}</Text>;
    }
    case "paragraph":
      return <Text style={styles.paragraph}>{renderInline((token as Tokens.Paragraph).tokens)}</Text>;
    case "text": // a tight list item's content
      return <Text>{renderInline([token])}</Text>;
    case "list":
      return <List list={token as Tokens.List} />;
    case "table":
      return <Table table={token as Tokens.Table} />;
    default:
      return null;
  }
}

function List({ list }: { list: Tokens.List }) {
  const start = typeof list.start === "number" ? list.start : 1;
  return (
    <View style={styles.list}>
      {list.items.map((item, i) => {
        const marker = item.task ? (item.checked ? "[X]" : "[  ]") : list.ordered ? `${start + i}.` : "•";
        return (
          <View key={i} style={styles.listItem}>
            <Text style={styles.listMarker}>{marker}</Text>
            <View style={styles.listBody}>
              {item.tokens
                .filter((child) => child.type !== "checkbox")
                .map((child, j) => (
                  <Block key={j} token={child} />
                ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Table({ table }: { table: Tokens.Table }) {
  const rows = [table.header, ...table.rows];
  // wrap={false} keeps the signature block on a single page.
  return (
    <View style={styles.table} wrap={false}>
      {rows.map((cells, i) => (
        <View key={i} style={styles.tableRow}>
          {cells.map((cell, j) => (
            <View key={j} style={[styles.tableCell, j === 0 ? styles.tableLabelCell : {}]}>
              <Text style={cell.header ? styles.bold : {}}>{renderInline(cell.tokens)}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * Maps inline tokens to text runs. The templates' inline HTML tags are dropped and
 * the text they wrap takes the matching style (as in the preview's CSS).
 */
function renderInline(tokens: Token[] = []): ReactNode[] {
  let tagStyle: Style | undefined;
  return tokens.map((token, i) => {
    if (token.type === "html") {
      tagStyle = token.text.startsWith("</")
        ? undefined
        : INLINE_TAG_STYLES.find(([tag]) => tag.test(token.text))?.[1];
      return null;
    }
    const node = inlineNode(token, i);
    return tagStyle ? (
      <Text key={i} style={tagStyle}>
        {node}
      </Text>
    ) : (
      node
    );
  });
}

function inlineNode(token: Token, key: number): ReactNode {
  switch (token.type) {
    case "strong":
      return <Text key={key} style={styles.bold}>{renderInline((token as Tokens.Strong).tokens)}</Text>;
    case "em":
      return <Text key={key} style={styles.italic}>{renderInline((token as Tokens.Em).tokens)}</Text>;
    case "link": {
      const link = token as Tokens.Link;
      return (
        <Link key={key} src={link.href} style={styles.link}>
          {renderInline(link.tokens)}
        </Link>
      );
    }
    case "br":
      return "\n";
    case "text": {
      const text = token as Tokens.Text;
      return text.tokens ? <Text key={key}>{renderInline(text.tokens)}</Text> : decodeEntities(text.text);
    }
    default:
      return "text" in token ? decodeEntities(String(token.text)) : null;
  }
}

/** Template text may contain HTML entities, which react-pdf would print literally. */
function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

const styles = StyleSheet.create({
  page: { paddingVertical: 54, paddingHorizontal: 60, fontFamily: FONT_FAMILY, fontSize: 10, lineHeight: 1.45 },
  h1: { fontWeight: "bold", fontSize: 17, textAlign: "center", marginBottom: 14 },
  h2: { fontWeight: "bold", fontSize: 11.5, marginTop: 6, marginBottom: 6 },
  h3: { fontWeight: "bold", fontSize: 11, marginTop: 10, marginBottom: 3 },
  paragraph: { marginBottom: 6 },
  bold: { fontWeight: "bold" },
  italic: { fontStyle: "italic" },
  link: { color: "#1d4ed8", textDecoration: "none" },
  label: { fontSize: 8.5, color: "#6b7280" },
  list: { marginBottom: 6 },
  listItem: { flexDirection: "row", marginBottom: 5 },
  listMarker: { width: 22 },
  listBody: { flex: 1 },
  table: { marginVertical: 10, borderTopWidth: 1, borderLeftWidth: 1, borderColor: "#9ca3af" },
  tableRow: { flexDirection: "row" },
  tableCell: { flex: 1, minHeight: 26, padding: 5, borderRightWidth: 1, borderBottomWidth: 1, borderColor: "#9ca3af" },
  tableLabelCell: { flex: 0.8 },
});

type Style = (typeof styles)[keyof typeof styles];

const INLINE_TAG_STYLES: [RegExp, Style][] = [
  [/^<label\b/i, styles.label],
  // Section headings and the defined field names the standard terms refer to (e.g. "Customer", "Fees").
  [/^<span class="(header_\d|\w+_link)"/i, styles.bold],
];
