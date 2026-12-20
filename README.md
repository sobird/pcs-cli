# pcs CLI

百度个人云存储（百度网盘）命令行工具。

[![npm][npm]][npm-url]
[![CI][build-status]][build-status-url]
[![License][license]][license-url]
[![Node][node]][node-url]
[![Bun][bun]][bun-url]
[![Install Size][size]][size-url]

## 特性

- 基于百度网盘开放平台最新 xpan API，支持 OAuth 授权与 token 刷新
- 上传：小文件单步上传，大文件自动三步分片（4MB 固定分片、串行 MD5、支持秒传）
- 下载：`filemetas` 获取 dlink 并跟随 302 走 CDN 节点流式下载，支持递归目录
- 浏览与搜索：目录列表分页、递归树、关键词搜索、语义搜索、分类/媒体列表、元信息查询
- 文件管理：创建目录、移动、复制、重命名、批量删除（删除前校验路径存在性）
- 全局 `--json` 输出、zsh 补全、自动重试（频控 / 并发任务 / 5xx / 网络错误）

## 环境要求

- Node.js `>= 20`（运行 CLI）
- Bun `>= 1.5.0`（仅开发、构建与测试）
- 已创建百度网盘开放平台应用，获取 `name`、`key`、`secret`：[创建应用][create-app-url] / [应用列表][app-list-url]

## 安装

```sh
npm i -g @sobird/pcs
```

## 使用

```sh
pcs [command] [options]
```

说明：

- 所有远端路径均相对于应用根目录 `/apps/<应用名>`，`/` 表示应用根目录。
- API 返回的 URL 编码路径/文件名在展示时会自动解码。
- 查询及管理命令支持全局 `--json` 输出（放在子命令前后均可），便于脚本处理：

```sh
pcs --json user
pcs list --json
```

### 可用命令

```bash
Commands:
  init [options]                          initialize baidu pcs
  list|ll [options] [path]                list directory contents
  meta [options] [path]                   get file meta by path
  quota [options]                         check your pcs status
  delete|rm [options] <remote...>         delete remote file(s)
  upload [options] [pattern] [remote]     upload local file
  refresh [options]                       refresh token
  download|dl [options] [remote] [local]  download remote file
  search [options] <key>                  search remote files by keyword
  mkdir [options] <path>                  create remote directory
  move [options] <source> <dest>          move remote file or directory
  copy|cp [options] <source> <dest>       copy remote file or directory
  rename [options] <path> <newname>       rename remote file or directory
  user|whoami [options]                   get current user info
  category [options] <category>           list files by category
  media [options] <type>                  list files by media type
  semantic [options] <query>              semantic search remote files
  metas [options] <fsids...>              query file info by fsid(s)
  backup [options] <local> <remote>       incremental backup local directory to remote directory
  completion [shell]                      generate shell completion script
  help [command]                          display help for command
```

## 授权与账户

### init

初始化应用信息并完成 OAuth 授权。参数可通过选项传入，也可根据交互提示填写：

```sh
pcs init -n <name> -k <key> -s <secret>
# 或交互式填写
pcs init
```

- 提供 `secret` 时使用**设备码模式**（支持 `refresh_token` 刷新）
- 不提供 `secret` 时使用**简化模式**（token 过期需重新授权）
- 已存在配置时会先确认是否覆盖
- 配置保存在 `~/.pcs/config.json`，权限为 `0600`，access_token 有效期 30 天

### refresh

刷新 `access_token`（保留原有 `name/key/secret` 配置）：

```sh
pcs refresh
```

> 说明：`refresh_token` 仅可使用一次，刷新后需使用响应中的新 `refresh_token`；若刷新失败旧 `refresh_token` 会失效，此时需要重新执行 `pcs init` 授权。

### user

查看当前授权用户信息：

```sh
pcs user
pcs whoami
```

### quota

查看云存储容量使用情况：

```sh
pcs quota
# 非 TTY 环境输出纯文本：1.62TB/3.1TB 52%
```

## 文件浏览与搜索

### list

列出目录内容（`ll` 为别名）。路径/文件名自动解码：

```sh
pcs list
pcs list /docs --start 0 --limit 100 --order size --desc
pcs list /docs --tree
```

- `--tree`：递归列出整个子树（`listall`，自动按 `cursor` 翻页）
- `--all`：自动按 `start` 翻页拉取当前目录全部条目（与 `--tree` 互斥）
- `--start` / `--limit`：分页（limit 上限 1000）
- `--max-pages`：`--all` / `--tree` 自动翻页的上限（默认 50，超过报错）
- `--order name|time|size`、`--desc`：排序
- `--folder`：只列目录

### search

按关键词搜索（`key` 最多 30 个字符，结果最多 500 条且不可调整）：

```sh
pcs search report
pcs search jpg -d /photos -c 3
pcs search report --no-recursive
```

- 默认递归搜索子目录，`--no-recursive` 仅搜当前目录
- `-d/--dir` 搜索目录、`-c/--category` 文件分类（1-7）

### meta / metas

- `meta [path]`：按路径查询文件元信息（xpan `method=meta`，仅支持文件路径；`--dlink` 返回下载直链）
- `metas <fsid...>`：按 `fs_id` 批量查询（`/xpan/multimedia?method=filemetas`）

```sh
pcs meta /docs/a.txt
pcs meta /docs/a.txt --dlink
pcs metas 123456789
pcs metas 123456789 987654321 --dlink
```

`meta` / `metas` 支持 `--dlink`（下载直链）；`metas` 另支持 `--thumb`（缩略图）、`--extra`（额外信息）。

### category

按分类列出文件（1 视频、2 音频、3 图片、4 文档、5 应用、6 其他、7 种子，可逗号分隔多个）：

```sh
pcs category 3
pcs category 4 -d /docs --ext docx,pdf --limit 50
pcs category 3 --no-recursive
```

支持 `--start`、`--limit`、`--order`、`--desc`、`--show-dir`、`--ext`。

### media

按媒体类型列出文件（`imagelist` / `videolist` / `doclist` / `btlist`，使用 `page`/`num` 分页）：

```sh
pcs media images -d /photos --page 1 --num 100
pcs media videos --no-recursive
pcs media docs
pcs media torrents
```

### semantic

自然语言语义搜索（`/xpan/unisearch`，`scene=mcpserver`，默认 `search_type=2`）：

```sh
pcs semantic "找去年的合同"
pcs semantic "旅行照片" -c 3 -n 50
pcs semantic "report" --search-type 1
```

> 注意：接口返回 `errno=0` 但列表为空时，可能表示应用没有语义搜索权限。

## 上传与下载

### upload

上传本地文件。`<= 4MB` 走单步上传，大文件自动走三步分片流程（`precreate` → `superfile2` → `create`，分片固定 4MB，MD5 串行计算）。本地绝对路径只保留文件名上传到远端目录，远端目录默认为 `/`：

```sh
# 默认上传当前目录所有文件到应用根目录
pcs upload
# 上传指定文件到目录
pcs upload archive.tgz /backup
# 重名策略：fail | newcopy | overwrite（默认 overwrite）
pcs upload --ondup newcopy
# 小文件也强制走三步分片上传
pcs upload --force-slice
# 分片并发上传
pcs upload --concurrency 3
```

### download

通过 `filemetas` 获取 dlink 后流式下载（dlink 会 302 到 CDN 节点，自动跟随；若接口返回有效 MD5 会在下载完成后校验，先写临时文件、校验通过后再落盘，失败不会破坏已存在的本地文件）：

```sh
# 默认递归下载应用根目录下所有文件到当前目录
pcs download
pcs download /docs ./docs
# 下载单个文件
pcs download /docs/a.txt ./a.txt
```

- 目录列表自动翻页；本地文件名会解码 API 返回的 URL 编码路径

## 文件管理

### mkdir

创建远程目录：

```sh
pcs mkdir /docs
pcs mkdir /docs --rtype 1
```

### move / copy / rename

移动、复制、重命名远程文件或目录：

```sh
pcs move /a.txt /backup
pcs move /a.txt /backup --newname b.txt --ondup overwrite
pcs copy /a.txt /backup
pcs cp /a.txt /backup --newname copy.txt
pcs rename /a.txt b.txt
```

`move/copy` 支持 `--newname` 与 `--ondup fail|newcopy|overwrite|skip`。

### delete

删除远程文件或目录（支持批量，删除前会校验路径存在性，不存在则报错退出）：

```sh
pcs rm /a.txt /b.txt
```

删除应用根目录 `/` 时会二次确认。

### backup

增量备份本地目录到远端目录（按相对路径保持目录结构）：

```sh
pcs backup ~/Documents /backup/docs
pcs backup ~/Documents /backup/docs --dry-run
pcs backup ~/Documents /backup/docs --exclude "*.log,build/**" --concurrency 3 --json
```

- 本地清单（manifest）默认保存在 `~/.pcs/manifests/`，记录 `size/mtime/md5`，可用 `--manifest <path>` 指定
- 默认忽略 `.git`、`node_modules`、`.DS_Store`，`--exclude` 可追加逗号分隔的 glob 规则
- 文件大小与 mtime 相同直接跳过；mtime 变化但 MD5 相同时跳过上传并更新清单
- 单个文件失败不会中断其他文件，结束后以非零退出码返回；下次运行只重试变化/失败的文件
- `--concurrency` 控制上传并发，`--dry-run` 仅输出计划（`planned`）
- `--prune`：删除远端目录中本地已不存在的文件及其遗留空目录（危险操作，永久删除，会在上传完成后执行；`--dry-run` 下不执行）

### 定时备份

建议用系统调度器调用 `pcs backup`，CLI 本身不内置守护进程。

cron 示例：

```cron
17 3 * * * cd /path/to/project && bunx @sobird/pcs backup ~/Documents /backup/docs --json >> ~/backup.log 2>&1
```

macOS launchd 示例（`~/Library/LaunchAgents/com.example.pcs-backup.plist`）：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.example.pcs-backup</string>
  <key>ProgramArguments</key>
  <array>
    <string>/path/to/bun</string>
    <string>x</string>
    <string>@sobird/pcs</string>
    <string>backup</string>
    <string>/Users/you/Documents</string>
    <string>/backup/docs</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key><integer>3</integer>
    <key>Minute</key><integer>17</integer>
  </dict>
  <key>StandardOutPath</key><string>/tmp/pcs-backup.log</string>
  <key>StandardErrorPath</key><string>/tmp/pcs-backup.err</string>
</dict>
</plist>
```

> 注意：`access_token` 30 天过期，配置中记录过期时间，过期后命令会在 stderr 提示执行 `pcs refresh`（刷新失败或简化模式需人工 `pcs init` 重新授权）。

## 其他

### completion

生成 zsh 补全脚本（输出到标准输出）：

```sh
pcs completion zsh > "${fpath[1]}/_pcs"
```

### 全局选项

- `--json`：JSON 输出（查询/管理命令）
- `-t, --token`：临时指定 access_token，覆盖本地配置
- `-V, --version`：显示版本

## 开发

```sh
bun install          # 安装依赖
bun run dev -- --help
bun run build        # bun build 打包到 dist/cli.js
bun test             # 单元与 CLI 集成测试
bun run typecheck
bun run lint
bun run format:check
```

### E2E 测试

需要先通过 `pcs init` 配置有效授权，然后运行：

```sh
bun run e2e
```

脚本会在应用目录下创建临时目录（`/pcs-e2e-<timestamp>`），覆盖用户信息、容量、列表分页/递归、上传（单步 + 多分片）、搜索、元信息、复制/移动/重命名、分类/媒体/语义搜索、dlink 下载、批量删除与 shell 补全，结束后自动清理临时目录和本地文件。设置 `PCS_E2E_KEEP=1` 可保留测试产物。

### 目录结构

```text
src/
├── cli.ts           # CLI 入口
├── commands/        # 子命令实现
├── services/
│   ├── auth/        # OAuth 授权模式
│   └── pcs/         # 网盘 API 客户端、类型与工具
└── utils/           # 配置、重试、进度、展示等通用工具
```

## License

[MIT][license-url]

[npm]: https://img.shields.io/npm/v/@sobird/pcs.svg
[npm-url]: https://www.npmjs.com/package/@sobird/pcs
[build-status]: https://img.shields.io/github/actions/workflow/status/sobird/pcs/ci.yml?label=CI&logo=github
[build-status-url]: https://github.com/sobird/pcs/actions/workflows/ci.yml
[license]: https://img.shields.io/npm/l/@sobird/pcs.svg
[license-url]: https://github.com/sobird/pcs/blob/master/LICENSE
[node]: https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white
[node-url]: https://nodejs.org/
[bun]: https://img.shields.io/badge/bun-1.5.0-f9f1e1?logo=bun&logoColor=black
[bun-url]: https://bun.sh/
[size]: https://packagephobia.com/badge?p=@sobird/pcs
[size-url]: https://packagephobia.com/result?p=@sobird/pcs
[create-app-url]: https://pan.baidu.com/union/console/createapp
[app-list-url]: https://pan.baidu.com/union/console/applist
