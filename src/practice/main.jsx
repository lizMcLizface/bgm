import React from 'react';
import { createRoot } from 'react-dom/client';
import PracticePage from './PracticePage';
import PageGuard from '../components/PageGuard.jsx';

createRoot(document.getElementById('root')).render(<PageGuard><PracticePage /></PageGuard>);
