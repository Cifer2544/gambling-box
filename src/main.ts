import './style.css';
import { mountGame } from './app';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('找不到应用挂载点 #app');
}
mountGame(root);
