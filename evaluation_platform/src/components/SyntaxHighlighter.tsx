import type { CSSProperties } from 'react';
import { Prism } from 'react-syntax-highlighter';


type SyntaxHighlighterProps = {
  language?: string,
  children: string | string[],
  style?: CSSProperties,
};
export default function SyntaxHighlighter(props: SyntaxHighlighterProps) {
  const defaultStyle = {
    overflow: 'auto',
    padding: '1em',
    margin: 0
  };

  return (
    <Prism
      language={props.language === 'sh' ? 'bash' : props.language}
      showLineNumbers
      useInlineStyles={false}
      lineNumberStyle={{ color: 'rgb(160, 161, 167)', fontStyle: 'italic' }}
      customStyle={props.style ? { ...defaultStyle, ...props.style } : defaultStyle}
    >
      {props.children}
    </Prism>
  )
}
