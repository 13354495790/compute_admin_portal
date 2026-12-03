# compute_admin_portal

基于 Vue 3 + TypeScript + Vite 的“算网安全平台 - 可信算力节点管理”前端项目。

## 技术栈

- Vue 3 + TypeScript
- Vite
- Pinia + Vue Router
- Tailwind CSS
- Axios + Zod
- SheetJS (xlsx)
- ESLint + Prettier
- Vitest

## 环境变量

复制 `.env.example` 为 `.env` 并按需修改：

```bash
VITE_API_BASE_URL=http://localhost:8080
```

## 启动

```bash
npm install
npm run dev
```

## 构建与校验

```bash
npm run lint
npm run test
npm run build
```

## Remote Files（独立应用）

仓库还包含一个独立的 React + Rust 远程文件管理器，保留现有 Vue 算力节点门户不变。Ubuntu 22.04 部署、认证和启动说明见 [`file-manager/README.md`](file-manager/README.md)。
