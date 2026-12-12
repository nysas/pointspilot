import ReactMarkdown, { type Components } from 'react-markdown';
import { Link } from 'react-router-dom';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';

/**
 * Assistant text is markdown from a model: treat it as untrusted.
 * Raw HTML is never parsed (react-markdown escapes it), the tree is sanitised, images are dropped,
 * and links are limited to approved app routes.
 */
const schema = {
  ...defaultSchema,
  tagNames: (defaultSchema.tagNames ?? []).filter(
    (t) => !['img', 'picture', 'source', 'video', 'iframe', 'input'].includes(t),
  ),
};

const APPROVED_PATHS = new Set(['/', '/catalog', '/wallet', '/concierge']);
const REWARD_PATH = /^\/rewards\/rw_\d{4}$/u;

function approvedDestination(href: string) {
  if (!/^(?:\/(?!\/)|https?:\/\/)/iu.test(href) || href.includes('\\')) return undefined;
  let url: URL;
  try {
    url = new URL(href, window.location.origin);
  } catch {
    return undefined;
  }
  if (url.origin !== window.location.origin) return undefined;
  if (!APPROVED_PATHS.has(url.pathname) && !REWARD_PATH.test(url.pathname)) return undefined;
  return url.pathname + url.search + url.hash;
}

const components: Components = {
  a: ({ href = '', children }) => {
    const destination = approvedDestination(href);
    return destination ? <Link to={destination}>{children}</Link> : <span>{children}</span>;
  },
};

export function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown rehypePlugins={[[rehypeSanitize, schema]]} components={components} skipHtml>
      {text}
    </ReactMarkdown>
  );
}
