# 箱子报价 · Gambling Box

单机离线小游戏「箱子报价」的 Web 版本（Vite + TypeScript，纯前端，可部署到 GitHub Pages 与朋友分享）。

> 正在重构中：原有的 Python / PyQt6 版本已迁移到 [`legacy-python/`](legacy-python/README.md) 保留。

## 开发

```powershell
npm install
npm run dev      # 本地开发
npm test         # 运行引擎测试
npm run build    # 类型检查并构建到 dist/
npm run preview  # 预览构建产物
```

## 重构进度

- [x] 第 1 步：初始化 Vite 项目 + 迁移 legacy-python + 引擎与测试
- [x] 第 2 步：静态 UI 骨架（5×5 网格、2×13 金额板、信息区、历史区、弹窗占位）
- [ ] 第 3 步：接入引擎（选箱、开箱、实时报价、二次确认、轮次推进）
- [ ] 第 4 步：第 6 轮终局二选一、结算、再来一局
- [ ] 第 5 步：响应式样式 + GitHub Actions 部署配置 + README
