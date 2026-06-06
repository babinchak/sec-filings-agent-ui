// Renders model-authored Markdown (the agent's final answer and its assistant
// message steps) as real UI instead of literal source. GFM is on, so pipe
// tables, task lists, and strikethrough work — finance answers lean on tables.
//
// Only the elements that benefit from Radix Themes are overridden:
//   • tables  → Radix Table.* (the headline win — grids render as real tables);
//   • links   → Radix Link target="_blank" → the main process' setWindowOpenHandler
//               opens them in the OS browser and denies in-app navigation;
//   • code    → inline as a Radix <Code> chip, fenced/indented as a <pre> block.
// Headings, lists, emphasis, blockquotes, and rules fall through to plain
// elements styled by `.agent-md` in agent.css with Radix tokens, so they inherit
// the container color — that's what lets the muted message-step variant recolor
// the whole block by just adding a class. react-markdown escapes raw HTML and
// sanitizes URLs by default, so there's no injection surface from model output.

import { Code, Link, Table } from '@radix-ui/themes'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

const COMPONENTS: Components = {
  a: ({ href, children }) => (
    <Link href={href} target="_blank" rel="noreferrer">
      {children}
    </Link>
  ),

  // react-markdown v9 dropped the `inline` flag, so distinguish block code from
  // inline code by its language class or an embedded newline (inline code is
  // single-line by definition). Block code renders inside the <pre> override.
  code: ({ className, children }) => {
    const text = String(children ?? '')
    const isBlock = /language-/.test(className ?? '') || text.includes('\n')
    if (isBlock) {
      return <code className="agent-md-codeblock">{text.replace(/\n+$/, '')}</code>
    }
    return <Code className="agent-md-code">{children}</Code>
  },
  pre: ({ children }) => <pre className="agent-md-pre">{children}</pre>,

  // GFM tables → a real Radix table. th/td forward GFM's alignment `style`.
  table: ({ children }) => (
    <Table.Root variant="surface" size="1" className="agent-md-table">
      {children}
    </Table.Root>
  ),
  thead: ({ children }) => <Table.Header>{children}</Table.Header>,
  tbody: ({ children }) => <Table.Body>{children}</Table.Body>,
  tr: ({ children }) => <Table.Row>{children}</Table.Row>,
  th: ({ children, style }) => (
    <Table.ColumnHeaderCell style={style}>{children}</Table.ColumnHeaderCell>
  ),
  td: ({ children, style }) => <Table.Cell style={style}>{children}</Table.Cell>
}

export function Markdown({
  children,
  className
}: {
  children: string
  className?: string
}): React.JSX.Element {
  return (
    <div className={className ? `agent-md ${className}` : 'agent-md'}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {children}
      </ReactMarkdown>
    </div>
  )
}
