# pcs CLI

百度个人云存储命令行接口

[![npm][npm]][npm-url]
[![CI][build-status]][build-status-url]
[![License][license]][license-url]
[![Node][node]][node-url]
[![Bun][bun]][bun-url]
[![Install Size][size]][size-url]

## 安装

```sh
npm i -g @sobird/pcs
```

## 使用

在终端执行下面命令：

```bash
pcs [command] [options]
```

查询及管理命令支持全局 `--json` 输出，便于脚本处理（放在子命令前后均可）：

```sh
pcs --json user
pcs list --json
```

### 可用命令

```bash
Commands:
  init [options]                          initialize baidu pcs
  refresh [options]                       refresh token
  quota [options]                         check your cloud storage status
  meta [options] [path]                   get path meta
  list|ll [options] [path]                list directory contents
  upload [options] [pattern] [remote]     upload local file
  download|dl [options] [remote] [local]  download remote file
  delete|rm [options] <remote...>         delete remote file(s)
  fetch [options] <url> [remote]          offline download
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
  completion [options] [shell]            generate shell completion script
  help [command]                          display help for command
```

### init

在初始化之前，需要提供百度PCS应用的name，key，secret。如果没有请访问 [创建应用](https://pan.baidu.com/union/console/createapp) 进行创建，如果已有应用请访问 [应用列表](https://pan.baidu.com/union/console/applist) 查看应用信息。

```sh
pcs init -n name -k key -s secret
# 或者 根据提示填写应用的name key secret
pcs init
# 如果本地已存在有效的access_token 再次运行该命令将会有如下提示
Your access token has not expired (expiration date: 2023-12-10 22:49:14).
? Do you want to continue initializing? › (y/N)
# 选择yes将会重新生成token，否则取消操作
```

初始化完成后，将在本地生成一个有效期30天的token，存放路径为`~/.pcs`（权限为 0600）。

### refresh

`access_token` 有效期30天，过期后支持刷新，刷新后的 `access_token` 有效期仍为 30 天，刷新 `access_token` 请按需刷新，不需要不停的刷新。

刷新请求，如果API返回失败，旧的 `refresh_token` 会失效，此时需要重新发起授权请求，获取新的 `access_token`、`refresh_token`，而不是使用旧的 `refresh_token` 循环再发起刷新请求。

`refresh_token` 只支持使用一次，`refresh_token` 使用后失效，下次刷新 `access_token` 时需要使用上一次刷新请求响应中的 `refresh_token`。

```sh
pcs refresh
Successfully refreshed token
```

### quota

该命令用来查看pcs配额状态

```sh
pcs quota
███████████████░░░░░░░░░░░░░░░ 1.6TB/3.1TB 51%
```

### meta

用于获取用户指定文件的meta信息，meta信息包括文件名字、文件创建时间、文件的下载地址等。

```sh
# 不指定路径，默认使用应用的根路径
pcs meta
{
  app_id: 123456,
  category: 6,
  ctime: 1699853947,
  extent_int3: 2919719500,
  extent_tinyint1: 0,
  extent_tinyint2: 0,
  extent_tinyint3: 0,
  extent_tinyint4: 0,
  from_type: 0,
  fs_id: 680163361072043,
  ifhassubdir: 0,
  isdelete: 0,
  isdir: 1,
  local_ctime: 1699853947,
  local_mtime: 1699853947,
  mtime: 1699873611,
  oper_id: 2919719500,
  owner_id: 0,
  owner_type: 0,
  parent_path: '/apps',
  path: '/apps/appName',
  privacy: 2,
  real_category: '',
  server_ctime: 1699853947,
  server_filename: 'appName',
  server_mtime: 1699873611,
  share: 0,
  size: 0,
  status: 0,
  tkbind_id: 0,
  user_id: 12345678,
  videotag: 0,
  wpfile: 0
}
```

### list

获取指定目录下的文件列表（接口返回的路径/文件名会自动 URL 解码）。

支持的选项：`--tree`（递归列出整个子树，自动按 cursor 翻页）、`--start`、`--limit`（1-1000）、`--order name|time|size`、`--desc`、`--folder`。

```sh
# 不指定路径，默认使用应用的根路径
pcs list
# 分页 + 按大小降序
pcs list /docs --start 0 --limit 100 --order size --desc
# 递归列出子树
pcs list /docs --tree
2023/11/13 13:40:12          1MB  split23.mp4
2023/11/13 13:40:14          1MB  split22.mp4
2023/11/13 13:40:15         107B  package.json
2023/11/13 13:40:17      527.7KB  IMG_3224.jpeg
2023/11/13 13:40:23       2.21MB  IMG_3222.jpeg
```

### upload

上传文件。小于等于 4MB 的文件走单步上传，大文件自动走三步分片上传（`precreate` → `superfile2` 分片上传 → `create` 合并，分片固定 4MB，MD5 串行计算）。本地绝对路径只保留文件名上传到远端目录，远端目录默认为应用根目录 `/`：

```sh
# 不指定本地文件路径，默认上传当前目录下的所有文件
pcs upload
# 重名策略：fail | newcopy | overwrite（默认 overwrite）
pcs upload --ondup newcopy
# 小文件也强制走三步分片上传
pcs upload --force-slice
```

### download

通过 `filemetas` 获取下载直链 dlink 后流式下载（不再使用旧版下载接口）：

```sh
# 不指定远程文件路径，默认下载远程根目录下的所有文件（递归子目录）
pcs download
```

### download

下载文件

```sh
# 不指定远程文件路径，默认下载远程根目录下的所有文件
pcs download
```

### delete

删除远程文件（支持一次删除多个）：

```sh
pcs rm /a.txt /b.txt
```

### fetch

离线下载(貌似不支持)

```sh
pcs fetch <url> [remote]
```

### search

按关键词搜索远程文件：

```sh
pcs search report
pcs search jpg -d /photos -c 3
pcs search report --no-recursive
```

搜索结果最多返回 500 条（平台固定限制），`--no-recursive` 可只搜索当前目录。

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

### category

按分类列出文件（1 视频、2 音频、3 图片、4 文档、5 应用、6 其他、7 种子，支持逗号分隔多个分类）：

```sh
pcs category 3
pcs category 4 -d /docs --ext docx,pdf --limit 50
pcs category 3 --no-recursive
```

### media

按媒体类型列出文件（`imagelist` / `videolist` / `doclist` / `btlist`，使用 `page`/`num` 分页）：

```sh
pcs media images -d /photos --page 1 --num 100
pcs media videos --no-recursive
pcs media docs
pcs media torrents
```

### semantic

语义搜索（自然语言，走 `/xpan/unisearch`，`scene=mcpserver`，默认 `search_type=2`）：

```sh
pcs semantic "找去年的合同"
pcs semantic "旅行照片" -c 3 -n 50
pcs semantic "report" --search-type 1
```

> 注意：接口返回 `errno=0` 但列表为空，可能表示应用没有语义搜索权限。

### metas

按 `fs_id` 查询文件信息（`/xpan/multimedia?method=filemetas`），支持 `--dlink`、`--thumb`、`--extra`：

```sh
pcs metas 123456789
pcs metas 123456789 987654321 --dlink
```

### user

查看当前授权用户信息：

```sh
pcs user
pcs whoami
```

### completion

生成 zsh 补全脚本（输出到标准输出）：

```sh
pcs completion zsh > "${fpath[1]}/_pcs"
```

## E2E 测试

需要先通过 `pcs init` 配置有效授权，然后运行：

```sh
bun run e2e
```

脚本会在应用目录下创建临时目录（`/pcs-e2e-<timestamp>`），覆盖用户信息、容量、列表分页/递归、上传（单步 + 多分片）、搜索、元信息、复制/移动/重命名、分类/媒体/语义搜索、dlink 下载、批量删除与 shell 补全，结束后自动清理临时目录和本地文件。设置 `PCS_E2E_KEEP=1` 可保留测试产物。

[npm]: https://img.shields.io/npm/v/@sobird/pcs.svg
[npm-url]: https://www.npmjs.com/package/@sobird/pcs
[build-status]: https://img.shields.io/github/actions/workflow/status/sobird/pcs-cli/ci.yml?label=CI&logo=github
[build-status-url]: https://github.com/sobird/pcs-cli/actions/workflows/ci.yml
[license]: https://img.shields.io/npm/l/@sobird/pcs.svg
[license-url]: https://github.com/sobird/pcs-cli/blob/master/LICENSE
[node]: https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white
[node-url]: https://nodejs.org/
[bun]: https://img.shields.io/badge/bun-1.4.5-f9f1e1?logo=bun&logoColor=black
[bun-url]: https://bun.sh/
[size]: https://packagephobia.com/badge?p=@sobird/pcs
[size-url]: https://packagephobia.com/result?p=@sobird/pcs
