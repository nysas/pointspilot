import { ButtonLink } from '../components/ui/Button';
import { wrapClass } from '../components/ui/Page';
import { StateMessage } from '../components/ui/StateMessage';
import { useDocumentTitle } from '../lib/hooks';

export default function NotFound() {
  useDocumentTitle('Page not found');
  return (
    <div className={wrapClass} style={{ paddingTop: 'var(--s-7)' }}>
      <h1 className="sr-only">Page not found</h1>
      <StateMessage
        title="This page swam off"
        actions={
          <>
            <ButtonLink to="/">Go home</ButtonLink>
            <ButtonLink to="/catalog" variant="secondary">
              Browse the catalogue
            </ButtonLink>
          </>
        }
      >
        The link may be old or mistyped. Your points are where you left them.
      </StateMessage>
    </div>
  );
}
