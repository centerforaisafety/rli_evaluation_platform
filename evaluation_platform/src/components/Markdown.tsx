import ReactMarkdown, { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import clsx from 'clsx';

// Components
import CodeBlock from '@/components/CodeBlock';


type MarkdownProps = {
  children: string,
  className?: string,
  components?: Components
}

export default function Markdown(props: MarkdownProps) {
  const components = props.components ?? {};

  return (
    <div className={clsx('markdown', props.className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw]}
        components={{
          pre(props) {
            const { children, node, ...rest } = props;
            if (children && typeof children === 'object' && 'props' in children) {
              const { children: grandChildren, className } = children.props as any; // TODO?

              const match = /language-(\w+)/.exec(className || '')
              return (
                <CodeBlock
                  className="my-4"
                  children={String(grandChildren).replace(/\n$/, '')}
                  language={match?.[1]}
                />
              )
            }

            return <pre {...rest}>{children}</pre>;
          },
          code(props) {
            return (
              <code className="bg-[#f0f0f0] py-0.5 px-1 rounded font-mono text-sm">
                {props.children}
              </code>
            )
          },
          ...components
        }}
      >
        {props.children}
      </ReactMarkdown>
    </div>
  )
}
