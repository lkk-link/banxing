# 伴行

面向大学生的 Windows 桌面搭档。可以把课程放进每周日历，为一个目标安排下一步，也可以带着正在读的文章或手头的资料继续对话。日程、目标、对话和附件保存在本机。智能对话通过本机的 Codex 连接模型。

当前版本为 **0.9.1**，使用 Electron 和 JavaScript 开发。

## 从源码运行

在 Windows 上准备 Git、Node.js 24 和 npm。在专用项目目录中打开 PowerShell，运行以下命令。

```powershell
git clone https://github.com/lkk-link/banxing.git 伴行源码
cd 伴行源码
npm.cmd ci
node scripts/download-translation.cjs
npm.cmd start
```

下载脚本从 Hugging Face 获取固定版本的英译中模型，供「新知」在本地翻译使用。文件清单和 SHA-256 记录在 [模型清单](models/Xenova/opus-mt-en-zh/download-manifest.json)。使用智能对话时，可在应用设置中连接并登录 Codex。日程和目标管理可离线使用。

## 测试和打包

| 命令 | 用途 |
| --- | --- |
| `npm.cmd test` | 运行数据、会话、文件导入和打包测试 |
| `npm.cmd run test:ui` | 使用隔离数据启动 Electron，验证主要界面操作 |
| `npm.cmd run package` | 生成 Windows 桌面版，入口在相邻目录 `伴行桌面/伴行.exe` |

源码运行时，用户数据位于源码目录下的 `data/`。打包运行时，用户数据位于 `伴行.exe` 旁的 `data/`。测试使用源码目录旁的 `work/`。更新已生成的桌面版前，请先从系统托盘退出伴行。

依赖版本见 [package-lock.json](package-lock.json)。第三方组件与字体的来源和许可见 [第三方声明](THIRD_PARTY_NOTICES.md)。
