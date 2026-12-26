import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, afterEach } from 'vitest';
import PageGuard from './PageGuard.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => vi.restoreAllMocks());

describe('PageGuard', () => {
    it('shows the page, and what happened with a way back when the page throws', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const box = document.createElement('div'), root = createRoot(box);
        const Page = ({ bad }) => { if (bad) throw new Error('no tempo'); return <p>fine</p>; };
        act(() => root.render(<PageGuard><Page /></PageGuard>));
        expect(box.textContent).toBe('fine');
        act(() => root.render(<PageGuard><Page bad /></PageGuard>));
        expect(box.querySelector('[role=alert]').textContent).toMatch(/Something broke[\s\S]*no tempo/);
        expect(box.querySelector('button').textContent).toBe('Reload the page');
        act(() => root.unmount());
    });
});
