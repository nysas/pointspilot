import type { ReactNode } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { Button, ButtonLink } from '../ui/Button';
import { wrapClass } from '../ui/Page';
import { StateMessage } from '../ui/StateMessage';

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={wrapClass} style={{ paddingTop: 'var(--s-7)' }}>
      <h1 className="sr-only">{title}</h1>
      {children}
    </div>
  );
}

/**
 * A page's code chunk failed to download: offline, or an old tab asking for a file a newer deploy
 * replaced. Browsers word it differently; Vite's preload helper says "Unable to preload CSS".
 */
function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === 'ChunkLoadError' ||
    /dynamically imported module|Importing a module script failed|error loading dynamically|Unable to preload CSS/i.test(
      error.message,
    )
  );
}

const reload = () => window.location.reload();

/**
 * The router's error screen for every page. It renders inside the shell, so the header and menu
 * still work, and always offers a way out: reload (fixes a stale or dropped chunk) or go home.
 */
export function RouteError() {
  const error = useRouteError();
  if (import.meta.env.DEV) console.error('[RouteError]', error);

  if (isRouteErrorResponse(error) && error.status === 404) {
    return (
      <Frame title="Page not found">
        <StateMessage
          kind="error"
          title="This page is unavailable"
          actions={<ButtonLink to="/">Go to the home page</ButtonLink>}
        >
          Check the address, or start again from the home page.
        </StateMessage>
      </Frame>
    );
  }

  const chunk = isChunkLoadError(error);
  return (
    <Frame title={chunk ? 'Page did not load' : 'Something went wrong'}>
      <StateMessage
        kind="error"
        title={chunk ? 'This page did not load' : 'This page stopped working'}
        actions={
          <>
            <Button onClick={reload}>Reload</Button>
            <ButtonLink to="/" variant="secondary" reloadDocument>
              Go to the home page
            </ButtonLink>
          </>
        }
      >
        {chunk
          ? 'PointsPilot may have been updated, or the connection dropped. Reload to get the latest version.'
          : 'Your points and history are safe. Reload the page, and if it keeps happening, start again from the home page.'}
      </StateMessage>
    </Frame>
  );
}
