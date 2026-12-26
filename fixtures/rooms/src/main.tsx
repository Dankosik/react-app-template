import { mountApplication } from './platform/assembly/application';
import { createProductRouter } from './product/router';
import './product/theme.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
mountApplication(root, createProductRouter);
