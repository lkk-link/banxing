# 伴行标题字体

`BanxingTitles-Semibold.ttf` 是 Noto Serif SC 的固定标题子集，字重 600。只用于品牌名称、页面名称和固定欢迎语；用户输入、可变文章标题与所有操作控件使用系统黑体。子集保留所需中文、基础拉丁字符、数字和中文标点，不需要联网加载。

- 上游：[Google Fonts / Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc)
- 上游文件：`NotoSerifSC[wght].ttf`，2026-11-16 取得。
- 上游 SHA-256：`050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9`。
- 许可证：SIL Open Font License 1.1，完整版权及许可见同目录 `OFL.txt`；原始版权信息亦保留在字体元数据中。
- 处理：选取固定标题所需字符、实例化为 600 字重、把派生字体命名为 `Banxing Titles`。没有改动字形。
- 重建：安装 Python `fontTools` 后运行 `python scripts/build-title-font.py <上游字体路径>`。

新增宋体标题时，将文字加入生成脚本的 `labels` 后重建；不要把此固定字符子集应用于用户内容。
