import { Component, type ReactNode } from 'react';
import { currentPass } from '../auth/session';
import { ReportForm } from './ReportForm';

/** Instead of a blank window when something breaks while drawing the app. */
export default class CrashScreen extends Component<{ children: ReactNode }, { error: Error | null; reporting: boolean }> {
  state = { error: null as Error | null, reporting: false };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    const what = String(this.state.error.message || this.state.error).slice(0, 500);
    return (
      <div className="crash-screen" role="alert">
        <h1>Something went wrong</h1>
        <p>Your work is saved up to the last change. Start again to go back to your projects.</p>
        <button className="tool go-button" onClick={() => location.reload()}>
          Start again
        </button>
        <p className="crash-detail">If it keeps happening, send us this: {what}</p>
        {this.state.reporting ? (
          <div className="crash-report">
            <ReportForm trade="" place="" detail={what} onClose={() => this.setState({ reporting: false })} />
          </div>
        ) : (
          currentPass() && (
            <button className="unit-switch" onClick={() => this.setState({ reporting: true })}>
              Send it to us
            </button>
          )
        )}
        {window.painttakeoff && (
          <button className="unit-switch" onClick={() => window.painttakeoff?.windowControls.close()}>
            Close Pricing Toolbox
          </button>
        )}
      </div>
    );
  }
}
