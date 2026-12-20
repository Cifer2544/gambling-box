import './style.css';
import { createApp } from './ui';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('找不到应用挂载点 #app');
}
createApp(root);
