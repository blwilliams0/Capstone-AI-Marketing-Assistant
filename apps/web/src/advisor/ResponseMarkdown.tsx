import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export function ResponseMarkdown({ text }: { text: string }) {
  return <div className="space-y-3 break-words text-sm leading-relaxed [&_h1]:text-base [&_h2]:text-base [&_h3]:text-base [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc [&_blockquote]:border-l-2 [&_blockquote]:border-studio-linen [&_blockquote]:pl-3 [&_th]:bg-studio-cream [&_th]:font-semibold [&_td]:border [&_th]:border [&_td]:p-2 [&_th]:p-2">
    <Markdown skipHtml disallowedElements={['img', 'input']} remarkPlugins={[remarkGfm]}
      urlTransform={(url) => /^https?:\/\//i.test(url) ? url : ''}
      components={{
        a: ({ href, children }) => href
          ? <a href={href} className="underline underline-offset-2" rel="noopener noreferrer" target="_blank">{children}</a>
          : <span>{children}</span>,
        h1: ({ children }) => <h3 className="text-base font-bold">{children}</h3>,
        h2: ({ children }) => <h3 className="text-base font-bold">{children}</h3>,
        h3: ({ children }) => <h3 className="text-base font-bold">{children}</h3>,
        table: ({ children }) => <div className="overflow-x-auto"><table className="w-full border-collapse text-left">{children}</table></div>,
      }}
    >{text}</Markdown>
  </div>;
}
