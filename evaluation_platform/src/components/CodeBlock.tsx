import SyntaxHighlighter from '@/components/SyntaxHighlighter';
import clsx from 'clsx';


type CodeBlockProps = {
  className?: string,
  children: string,
  language?: string
}
export default function CodeBlock(props: CodeBlockProps) {
  return (
    <div className={clsx('rounded-lg border border-black/10', props.className)}>
      <div className="text-xs bg-black/5 rounded-t-lg px-4 py-0.5 text-secondary border-b border-black/10">
        Code{props.language && ` (${props.language})`}:{' '}
        {/* TODO: animate this with a popup */}
        <button onClick={() => navigator.clipboard.writeText(props.children)} className="hover:underline">
          (copy)
        </button>
      </div>
      <div className="bg-[#f0f0f0] rounded-b-lg overflow-hidden text-xs">
        <SyntaxHighlighter language={props.language}>
          {props.children}
        </SyntaxHighlighter>
      </div>
    </div>
  )
}
