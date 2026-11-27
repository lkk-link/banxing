# 伴行开发指南

伴行使用 Electron 和 JavaScript，业务记录保存在本地 SQLite 数据库里。以下命令在 Windows PowerShell 中运行，使用 Git、Node.js 24 和随 Node.js 安装的 npm。

## 运行

在一个专用项目目录里克隆仓库。测试和打包脚本会在源码目录旁分别创建 `work/` 和 `伴行桌面/`。

```powershell
git clone https://github.com/lkk-link/banxing.git 伴行源码
cd 伴行源码
npm.cmd ci
node scripts/download-translation.cjs
npm.cmd start
```

`npm.cmd ci` 按锁文件安装依赖。下载脚本从 Hugging Face 获取固定版本的英译中模型，供「新知」离线翻译。只调整日程或界面时可以跳过模型下载。需要智能对话时，先安装 Codex，然后在伴行的「设置 → 账号与模型」中连接、登录。[模型文件清单与 SHA-256](../models/Xenova/opus-mt-en-zh/download-manifest.json)

## 从哪里改

| 位置 | 内容 |
| --- | --- |
| [ui/](../ui/) | 主窗口、每日新知窗口和桌面搭档的页面、样式与交互。主窗口从 `index.html` 载入。 |
| [main.cjs](../main.cjs) · [preload.cjs](../preload.cjs) | Electron 窗口、托盘，以及界面与主进程之间的调用。 |
| [lib/](../lib/) | 数据存储、目标排程、对话、文件导入、资讯与提醒。 |
| [skills/](../skills/) | 伴行在安排课表、拆解目标和规划一周时使用的指引。 |
| [tests/](../tests/) · [scripts/](../scripts/) | 自动化测试，以及打包、下载模型和重建标题字体的脚本。 |

## 测试

```powershell
npm.cmd test
npm.cmd run test:ui
```

第一条执行数据、会话、文件导入和打包逻辑测试。第二条启动真实的 Electron 窗口，检查输入消息、编辑日程、切换对话等操作。它们将临时数据写入相邻的 `work/`。对话回归使用模拟的模型响应。

## 打包 Windows 桌面版

先完成依赖安装和模型下载。如果要更新已有的桌面版，先从系统托盘退出伴行。

```powershell
npm.cmd run package
```

完成后打开 `../伴行桌面/伴行.exe`。若已有完整桌面版，且本次只改了应用代码或资源，可以使用 `npm.cmd run package -- --app-only` 更新它的 `resources/app`。打包脚本将上一份应用代码保留在 `resources/app.previous-*`。

源码版使用仓库内的 `data/`，桌面版使用 `伴行.exe` 旁的 `data/`。要备份自己的对话、日程和附件，请先退出正在使用的那个版本，再复制对应的整个 `data/`。这个目录含个人资料和登录状态，请留在本机或自己的备份位置。

准确的依赖版本见 [package-lock.json](../package-lock.json)。第三方组件与字体的来源、许可见[第三方声明](../THIRD_PARTY_NOTICES.md)。
