import './style.css';
import { mountGame } from './app';

/** 桌面设计稿尺寸（CSS 像素），与 style.css 中 .app-shell 的宽高保持一致。 */
const DESIGN_WIDTH = 1440;
const DESIGN_HEIGHT = 900;

/** 竖屏手机整页会被 CSS 顺时针旋转 90°，缩放时需按旋转后的宽高计算。 */
const ROTATED_PORTRAIT_QUERY = '(orientation: portrait) and (max-width: 768px)';

/** 按屏幕大小等比缩放固定画布，多出的区域只露出背景。 */
function updateStageScale(): void {
  const rotated = window.matchMedia(ROTATED_PORTRAIT_QUERY).matches;
  const width = rotated ? window.innerHeight : window.innerWidth;
  const height = rotated ? window.innerWidth : window.innerHeight;
  const scale = Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);
  document.documentElement.style.setProperty('--stage-scale', String(scale));
}

updateStageScale();
window.addEventListener('resize', updateStageScale);
window.addEventListener('orientationchange', () => {
  setTimeout(updateStageScale, 100);
});
window.visualViewport?.addEventListener('resize', updateStageScale);

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('找不到应用挂载点 #app');
}
mountGame(root);
