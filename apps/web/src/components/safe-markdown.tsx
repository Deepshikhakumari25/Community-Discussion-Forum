import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export function SafeMarkdown({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          a: ({ href, children: linkText }) => (
            <a
              href={href}
              rel="nofollow noopener noreferrer"
              target="_blank"
            >
              {linkText}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
