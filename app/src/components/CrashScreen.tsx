import { Component, type ReactNode } from 'react';

/** Instead of a blank window when something breaks while drawing the app. */
export default class CrashScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash-screen" role="alert">
        <h1>Something went wrong</h1>
        <p>Your work is saved up to the last change. Start again to go back to your projects.</p>
        <button className="go-button" onClick={() => location.reload()}>
          Start again
        </button>
        <p className="crash-detail">If it keeps happening, send us this: {String(this.state.error.message || this.state.error)}</p>
        {window.painttakeoff && (
          <button className="unit-switch" onClick={() => window.painttakeoff?.windowControls.close()}>
            Close PaintTakeoff
          </button>
        )}
      </div>
    );
  }
}
