import React from 'react';
import { createRoot } from 'react-dom/client';
import InputPage from './InputPage';
import PageGuard from '../components/PageGuard.jsx';

createRoot(document.getElementById('root')).render(<PageGuard><InputPage /></PageGuard>);
