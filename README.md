# Gambling Box · 箱子报价

纯前端单机小游戏（Vite + TypeScript），26 个固定奖池、6 轮开箱、随时接受报价，可部署到 GitHub Pages 与朋友分享。

部署后访问：<https://cifer2544.github.io/gambling-box/>

> 旧版 Python / PyQt6 实现已迁移到 [`legacy-python/`](legacy-python/README.md) 保留备查。

## 玩法规则

- 奖池固定为 26 个金额（0.01 ~ 1,000,000），展示在左侧「奖池金额」。
- 开局从 25 个箱子中任选 1 个作为隐藏的「玩家箱」，坚持到最后可拿走它的真实金额。
- 共 6 轮，每轮需开箱数依次为 8、6、4、3、2、2；报价比例为 20%、32%、44%、56%、68%、80%。
- 当前报价 = 剩余未开箱的金额期望 × 当前轮比例（内部以「分」为整数精确计算，四舍五入取整）。
- 每轮至少开 1 个箱子后才能接受报价，接受前会二次确认，中途成交立即结算。
- 第 6 轮只剩最后 1 个场上箱子时进入终局二选一：接受报价成交，或确认开箱直接拿走玩家箱真实金额。
- 结算展示是否成交、成交轮次、获得金额、玩家箱真实金额、盈亏对比、历史最高报价与报价记录，可随时再来一局。

## 本地开发

```powershell
npm install
npm run dev      # 启动本地开发服务器
npm test         # 运行引擎与界面集成测试
npm run build    # 类型检查并构建到 dist/
npm run preview  # 预览构建产物
```

## 部署到 GitHub Pages

仓库已配置 GitHub Actions 工作流 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)：每次推送到 `main` 或手动触发 workflow 后，会自动运行测试、构建并发布 `dist/`，**不需要额外维护或推送独立的分支/仓库，推送源码后线上网站会自动同步更新**。

首次部署前需确认 GitHub 仓库已启用 Pages：**Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**（工作流中也已配置尝试自动启用；若提示未启用 Pages，请按此手动设置一次）。之后每次 `git push origin main` 等 Actions 完成即可看到更新。

`vite.config.ts` 中已设置 `base: './'`，构建产物使用相对路径，可直接部署在 `https://<用户名>.github.io/<仓库名>/` 子路径下。

## 项目结构

```text
src/
  config.ts   奖池、轮次与比例等常量（金额以分为单位）
  engine.ts   纯游戏引擎：状态机、选箱/开箱、期望与报价计算、结算
  ui.ts       静态 UI 结构构建
  app.ts      GameApp：连接引擎与 DOM、弹窗、结算与再来一局
  style.css   冷冽深色主题与 1440×900 固定设计画布样式
  assets/background.jpg  页面背景图
  main.ts     应用入口（按屏幕大小等比缩放固定画布）
tests/
  engine.test.ts  引擎单元测试
  app.test.ts     jsdom 界面集成测试
legacy-python/    旧版 Python / PyQt6 实现（保留备查）
.github/workflows/deploy.yml  GitHub Pages 自动部署
```

## 重构进度

- [x] 第 1 步：初始化 Vite 项目 + 迁移 legacy-python + 引擎与测试
- [x] 第 2 步：静态 UI 骨架（5×5 网格、2×13 金额板、信息区、历史区、弹窗占位）
- [x] 第 3 步：接入引擎（选箱、开箱、实时报价、二次确认、轮次推进）
- [x] 第 4 步：第 6 轮终局二选一、结算、再来一局
- [x] 第 5 步：响应式样式 + GitHub Actions 部署配置 + README
