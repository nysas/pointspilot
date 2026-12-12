import { Component, type ErrorInfo, type ReactNode } from 'react';
import { StateMessage } from './StateMessage';
import { Button } from './Button';

interface Props {
  children: ReactNode;
  /** Shown in the fallback title, e.g. "The concierge". */
  area?: string;
  onReset?: () => void;
}

/** Catches render errors so one broken view never blanks the whole app. Wraps the chat (brief §08). */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) console.error('[ErrorBoundary]', error, info.componentStack);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <StateMessage
        kind="error"
        title={`${this.props.area ?? 'This part of the page'} stopped working`}
        actions={
          <Button
            onClick={() => {
              this.props.onReset?.();
              this.setState({ error: null });
            }}
          >
            Try again
          </Button>
        }
      >
        Your points and history are safe. Try again, or reload the page if it keeps happening.
      </StateMessage>
    );
  }
}
