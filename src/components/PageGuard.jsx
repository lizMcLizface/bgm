// Keeps an error while drawing from leaving a blank page: React takes the whole page down when a component throws,
// so every page's root stands inside this one, which says what happened and offers a reload. What is saved in the
// browser is left alone. Styled inline: it has to look right on every page, whatever that page's stylesheet does.
import React from 'react';

const box = { maxWidth: 520, margin: '12vh auto', padding: '24px 28px', borderRadius: 12, border: '1px solid #4a463f', background: '#1f1d1a', color: '#efe6d2', font: '15px/1.5 system-ui, sans-serif' };
const button = { font: 'inherit', color: 'inherit', background: '#3a2f1c', border: '1px solid #6b5426', borderRadius: 7, padding: '7px 14px', cursor: 'pointer' };

export default class PageGuard extends React.Component {
    state = { error: null };
    static getDerivedStateFromError(error) { return { error }; }
    componentDidCatch(error, info) { console.error('The page stopped:', error, info?.componentStack); }

    render() {
        const { error } = this.state;
        if (!error) return this.props.children;
        return (
            <div role="alert" style={box}>
                <h1 style={{ margin: '0 0 8px', fontSize: 22 }}>Something broke on this page</h1>
                <p style={{ margin: '0 0 14px' }}>Reloading usually brings it back. What was saved in this browser is still there.</p>
                <p style={{ display: 'flex', gap: 12, alignItems: 'center', margin: '0 0 14px' }}>
                    <button type="button" style={button} onClick={() => window.location.reload()}>Reload the page</button>
                    <a style={{ color: '#8ab4f0' }} href={import.meta.env.BASE_URL}>Go to the main page</a>
                </p>
                <details>
                    <summary style={{ cursor: 'pointer' }}>What went wrong</summary>
                    <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, userSelect: 'text' }}>{String(error?.stack || error)}</pre>
                </details>
            </div>
        );
    }
}
