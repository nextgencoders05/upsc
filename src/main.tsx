import Portal from "./mock/Portal";
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './Account';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App /><Portal />
  </React.StrictMode>
);
