/**
 * Baidu Personal Cloud Storage Services
 *
 * sobird<i@sobird.me> at 2023/11/09 19:42:40 created.
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import { dirname, join, relative } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios';
import Progress from 'progress';

import { PCSApiError, type RetryOptions, withRetry } from '../utils/retry';

export interface PCSNode {
  app_id: number;
  black_tag: number;
  category: number;
  ctime: number;
  from_type: number;
  fs_id: number;
  isdelete: number;
  isdir: 0 | 1;
  local_ctime: number;
  local_mtime: number;
  mtime: number;
  oper_id: number;
  owner_id: number;
  owner_type: number;
  path: string;
  real_category: string;
  server_ctime: number;
  server_filename: string;
  server_mtime: number;
  share: 0;
  size: number;
  status: number;
  tkbind_id: number;
  user_id: number;
  wpfile: number;
}

export interface PCSMeta extends PCSNode {
  extent_int3: number;
  extent_int8: number;
  extent_tinyint1: number;
  extent_tinyint2: number;
  extent_tinyint3: number;
  extent_tinyint4: number;
  ifhassubdir: 0 | 1;
  privacy: 0 | 1;
  source: 0 | 1;
  videotag: number;
}

// 用户信息
export interface OAuthUserInfo {
  avatar_url: string;
  baidu_name: string;
  errmsg: string;
  errno: number;
  netdisk_name: string;
  request_id: string;
  uk: number;
  vip_type: number;
}

interface PCSQuotaResponse {
  quota: number;
  used: number;
}

interface QuotaApiResponse extends PCSApiErrorData {
  total: number;
  used: number;
  free?: number;
  expire?: boolean;
}

interface PCSMetaResponse {
  list: [PCSMeta];
  request_id: number;
}

interface PcsFile {
  server_filename: string;
  server_ctime: number;
  server_mtime: number;
  size: number;
  isdir: 0 | 1;
  path: string;
}

interface PCSListResponse {
  errno?: number;
  errmsg?: string;
  list: PcsFile[];
  has_more?: number;
  cursor?: number;
  request_id?: number | string;
}

export interface PCSListOptions {
  start?: number;
  limit?: number;
  order?: 'name' | 'time' | 'size';
  desc?: boolean;
  folder?: boolean;
}

export interface PCSUploadResponse {
  ctime: number;
  fs_id: number;
  md5: string;
  mtime: number;
  path: string;
  size: number;
  request_id: number;
}

export const ONDUP_STRATEGIES = ['fail', 'newcopy', 'overwrite', 'skip'] as const;
export type OndupStrategy = (typeof ONDUP_STRATEGIES)[number];

export function isOndupStrategy(value: string): value is OndupStrategy {
  return ONDUP_STRATEGIES.some((strategy) => strategy === value);
}

export interface PCSXpanFile {
  fs_id: number;
  path: string;
  server_filename?: string;
  size: number;
  server_mtime: number;
  server_ctime?: number;
  isdir: 0 | 1;
  category?: number;
  md5?: string;
}

export interface PCSSearchResponse {
  errno: number;
  errmsg?: string;
  request_id?: number | string;
  has_more?: number;
  list: PCSXpanFile[];
}

export interface PCSSearchOptions {
  dir?: string;
  category?: number;
  recursion?: boolean;
  web?: boolean;
}

export interface PCSMkdirResponse {
  errno: number;
  errmsg?: string;
  fs_id?: number;
  category?: number;
  path?: string;
  ctime?: number;
  mtime?: number;
  isdir?: 0 | 1;
  status?: number;
}

export interface PCSFileManagerInfo {
  errno: number;
  path: string;
}

export interface PCSFileManagerResponse {
  errno: number;
  errmsg?: string;
  info?: PCSFileManagerInfo[];
  taskid?: number;
  request_id?: number | string;
}

export interface PCSMoveCopyOptions {
  newname?: string;
  ondup?: OndupStrategy;
  async?: 0 | 1 | 2;
}

export interface PCSRenameOptions {
  async?: 0 | 1 | 2;
}

export type PCSRtype = 0 | 1 | 2 | 3;

export interface PCSFileMetaItem {
  errno?: number;
  fs_id: number;
  path?: string;
  filename?: string;
  server_filename?: string;
  size?: number;
  md5?: string;
  dlink?: string;
  isdir?: 0 | 1;
  category?: number;
  server_mtime?: number;
  server_ctime?: number;
}

export interface PCSFileMetaResponse {
  errno: number;
  errmsg?: string;
  request_id?: number | string;
  list?: PCSFileMetaItem[];
}

export interface PCSPrecreateResponse {
  errno: number;
  errmsg?: string;
  request_id?: number | string;
  uploadid: string;
  block_list?: number[];
  return_type?: 1 | 2;
}

export interface PCSSliceUploadResponse {
  md5: string;
  request_id?: number | string;
}

export interface PCSUploadCreateResponse {
  errno: number;
  errmsg?: string;
  fs_id: number;
  path: string;
  size: number;
  md5?: string;
  ctime?: number;
  mtime?: number;
  request_id?: number | string;
}

export interface PCSCategoryListOptions {
  parentPath?: string;
  recursion?: boolean;
  showDir?: boolean;
  ext?: string;
  start?: number;
  limit?: number;
  order?: 'name' | 'time' | 'size';
  desc?: boolean;
}

export interface PCSCategoryListResponse {
  errno: number;
  errmsg?: string;
  list?: PCSXpanFile[];
  has_more?: 0 | 1;
  cursor?: number;
  request_id?: number | string;
}

export interface PCSCategoryInfoResponse {
  errno: number;
  errmsg?: string;
  info: Record<string, { count: number; size: number }>;
  request_id?: number | string;
}

export interface PCSListAllOptions {
  recursion?: boolean;
  order?: 'name' | 'time' | 'size';
  desc?: boolean;
  start?: number;
  limit?: number;
  ctime?: number;
  mtime?: number;
}

export interface PCSListAllResponse {
  errno: number;
  errmsg?: string;
  list: PCSXpanFile[];
  has_more?: 0 | 1;
  cursor?: number;
  request_id?: number | string;
}

export type PCSMediaListType = 'imagelist' | 'videolist' | 'doclist' | 'btlist';

export interface PCSMediaListOptions {
  parentPath?: string;
  page?: number;
  num?: number;
  order?: 'name' | 'time' | 'size';
  desc?: boolean;
  recursion?: boolean;
  web?: boolean;
}

export interface PCSMediaListResponse {
  errno: number;
  errmsg?: string;
  info?: PCSXpanFile[];
  request_id?: number | string;
}

export interface PCSSemanticSearchOptions {
  dirs?: string[];
  categories?: number[];
  num?: number;
  searchType?: 0 | 1 | 2;
  sources?: number[];
}

export interface PCSSemanticSearchResponse {
  errno: number;
  errmsg?: string;
  list?: PCSXpanFile[];
  request_id?: number | string;
}

interface RawUniSearchResponse {
  errno?: number;
  errmsg?: string;
  error_no?: number;
  error_msg?: string;
  list?: PCSXpanFile[];
  data?: Array<{ source?: number; list?: PCSXpanFile[] }>;
  request_id?: number | string;
}

interface PCSApiErrorData {
  errno?: number;
  errmsg?: string;
}

const XPAN_BASE_URL = 'https://pan.baidu.com/rest/2.0';

export const UPLOAD_SLICE_SIZE = 4 * 1024 * 1024;

function ensureOk<T>(data: T): T {
  if (typeof data === 'object' && data !== null && 'errno' in data) {
    const errno = data.errno;
    if (typeof errno === 'number' && errno !== 0) {
      const errmsg = 'errmsg' in data && typeof data.errmsg === 'string' ? data.errmsg : '';
      throw new PCSApiError(errno, errmsg);
    }
  }
  return data;
}

// request_id is a 19-digit integer; stringify it before JSON.parse to avoid precision loss.
function parseResponseData(data: unknown): unknown {
  if (typeof data !== 'string' || data === '') {
    return data;
  }
  const patched = data.replace(/"request_id":\s*(\d+)(?=[,}\s])/gu, '"request_id":"$1"');
  const parsed: unknown = JSON.parse(patched);
  return parsed;
}

function isUploadResponse(value: unknown): value is PCSUploadResponse {
  return typeof value === 'object' && value !== null && 'md5' in value;
}

function isSliceUploadResponse(value: unknown): value is PCSSliceUploadResponse {
  return typeof value === 'object' && value !== null && 'md5' in value && typeof value.md5 === 'string';
}

function uploadErrorMessage(body: unknown, statusCode: number): string {
  if (typeof body === 'object' && body !== null && 'error_msg' in body) {
    return String(body.error_msg);
  }
  return `HTTP ${statusCode}`;
}

export class PCSClient {
  public get rootdir(): string {
    return join('/apps', this.name);
  }

  protected axios: AxiosInstance;

  constructor(
    public readonly name: string,
    public readonly token: string,
    private readonly retryOptions: RetryOptions = {},
  ) {
    this.axios = axios.create({
      timeout: 10000,
      baseURL: 'https://pcs.baidu.com/rest/2.0',
      transformResponse: [parseResponseData],
    });
  }

  private async requestData<T>(config: AxiosRequestConfig): Promise<T> {
    return withRetry(async () => {
      const response = await this.axios.request<T>(config);
      return ensureOk(response.data);
    }, this.retryOptions);
  }

  /**
   * 获取用户信息（用访问令牌获取用户资料）
   *
   * @param accessToken
   */

  public async userInfo(): Promise<OAuthUserInfo> {
    const data = await this.requestData<OAuthUserInfo>({
      method: 'get',
      url: '/xpan/nas',
      baseURL: XPAN_BASE_URL,
      params: {
        method: 'uinfo',
        vip_version: 2,
        access_token: this.token,
      },
    });

    return ensureOk(data);
  }

  /**
   * 查询容量信息
   *
   * @param access_token
   * @returns
   */
  public async quota(): Promise<PCSQuotaResponse> {
    const data = await this.requestData<QuotaApiResponse>({
      method: 'get',
      url: '/api/quota',
      baseURL: 'https://pan.baidu.com',
      params: {
        access_token: this.token,
        checkfree: 1,
        checkexpire: 1,
      },
    });
    const result = ensureOk(data);
    return { quota: result.total, used: result.used };
  }

  /**
   * 查询文件信息
   *
   * @param access_token
   * @param path
   * @returns
   */
  public async meta(path: string): Promise<PCSMetaResponse> {
    return this.requestData<PCSMetaResponse>({
      method: 'get',
      url: '/pcs/file',
      params: {
        method: 'meta',
        access_token: this.token,
        path: this.resolve(path),
      },
    });
  }

  /** 按路径获取文件元信息（仅文件，不含目录） */
  public async fileMeta(path: string, options: { dlink?: boolean } = {}): Promise<PCSFileMetaItem> {
    const params: Record<string, string | number> = {
      method: 'meta',
      access_token: this.token,
      path: this.resolve(path),
    };
    if (options.dlink === true) {
      params.dlink = 1;
    }
    const data = await this.requestData<PCSFileMetaResponse>({
      method: 'get',
      url: '/xpan/file',
      baseURL: XPAN_BASE_URL,
      params,
    });
    const result = ensureOk(data);
    const item = result.list?.[0];
    if (item === undefined) {
      throw new Error(`file not found: ${path}`);
    }
    if (item.errno !== undefined && item.errno !== 0) {
      throw new Error(`errno ${item.errno}`);
    }
    return item;
  }

  /** 按 fsid 批量查询文件元信息（可获取下载直链 dlink） */
  public async fileMetas(
    fsids: number[],
    options: { dlink?: boolean; thumb?: boolean; extra?: boolean } = {},
  ): Promise<PCSFileMetaResponse> {
    if (fsids.length === 0 || fsids.length > 100) {
      throw new RangeError('fsids must contain 1 to 100 items');
    }
    const params: Record<string, string | number> = {
      method: 'filemetas',
      access_token: this.token,
      fsids: JSON.stringify(fsids),
    };
    if (options.dlink === true) {
      params.dlink = 1;
    }
    if (options.thumb === true) {
      params.thumb = 1;
    }
    if (options.extra === true) {
      params.extra = 1;
    }
    const data = await this.requestData<PCSFileMetaResponse>({
      method: 'get',
      url: '/xpan/multimedia',
      baseURL: XPAN_BASE_URL,
      params,
    });
    return ensureOk(data);
  }

  /**
   * 获取文件列表
   *
   * @param path
   * @returns
   */
  public async list(path: string, options: PCSListOptions = {}): Promise<PCSListResponse> {
    const params: Record<string, string | number> = {
      method: 'list',
      access_token: this.token,
      dir: this.resolve(path),
      start: options.start ?? 0,
    };
    if (options.limit !== undefined) {
      params.limit = Math.min(Math.max(options.limit, 1), 1000);
    }
    if (options.order !== undefined) {
      params.order = options.order;
    }
    if (options.desc !== undefined) {
      params.desc = options.desc ? 1 : 0;
    }
    if (options.folder !== undefined) {
      params.folder = options.folder ? 1 : 0;
    }

    const data = await this.requestData<PCSListResponse>({
      method: 'get',
      url: '/xpan/file',
      baseURL: XPAN_BASE_URL,
      params,
    });
    const result = ensureOk(data);
    return { ...result, list: result.list ?? [] };
  }

  /** 递归获取指定目录文件列表（单页，使用 cursor 翻页） */
  public async listAll(path: string, options: PCSListAllOptions = {}): Promise<PCSListAllResponse> {
    const params: Record<string, string | number> = {
      method: 'listall',
      access_token: this.token,
      path: this.resolve(path),
      recursion: options.recursion === false ? 0 : 1,
      start: options.start ?? 0,
      limit: Math.min(Math.max(options.limit ?? 1000, 1), 10000),
    };
    if (options.order !== undefined) {
      params.order = options.order;
    }
    if (options.desc !== undefined) {
      params.desc = options.desc ? 1 : 0;
    }
    if (options.ctime !== undefined) {
      params.ctime = options.ctime;
    }
    if (options.mtime !== undefined) {
      params.mtime = options.mtime;
    }

    const data = await this.requestData<PCSListAllResponse>({
      method: 'get',
      url: '/xpan/multimedia',
      baseURL: XPAN_BASE_URL,
      params,
    });
    const result = ensureOk(data);
    return { ...result, list: result.list ?? [] };
  }

  /** 递归列出整棵子树（自动用 cursor 翻页） */
  public async listTree(
    path: string,
    options: Omit<PCSListAllOptions, 'start'> & { maxPages?: number } = {},
  ): Promise<PCSXpanFile[]> {
    const maxPages = options.maxPages ?? 50;
    const all: PCSXpanFile[] = [];
    let start = 0;

    for (let page = 0; page < maxPages; page += 1) {
      // oxlint-disable-next-line no-await-in-loop
      const result = await this.listAll(path, { ...options, start });
      all.push(...result.list);
      if (result.has_more !== 1 || result.cursor === undefined) {
        return all;
      }
      start = result.cursor;
    }

    throw new Error(`listall for ${path} exceeded ${maxPages} pages`);
  }

  /** 按媒体类型列出文件（imagelist / videolist / doclist / btlist） */
  public async mediaList(type: PCSMediaListType, options: PCSMediaListOptions = {}): Promise<PCSXpanFile[]> {
    const params: Record<string, string | number> = {
      method: type,
      access_token: this.token,
      recursion: options.recursion === false ? 0 : 1,
    };
    if (options.parentPath !== undefined) {
      params.parent_path = this.resolve(options.parentPath);
    }
    if (options.page !== undefined) {
      params.page = options.page;
    }
    if (options.num !== undefined) {
      params.num = options.num;
    }
    if (options.order !== undefined) {
      params.order = options.order;
    }
    if (options.desc !== undefined) {
      params.desc = options.desc ? 1 : 0;
    }
    if (options.web === true) {
      params.web = 1;
    }

    const data = await this.requestData<PCSMediaListResponse>({
      method: 'get',
      url: '/xpan/file',
      baseURL: XPAN_BASE_URL,
      params,
    });
    const result = ensureOk(data);
    return result.info ?? [];
  }

  /** 删除文件 */
  public async delete(path: string): Promise<PCSFileManagerResponse> {
    return this.deleteMany([path]);
  }

  /** 批量删除文件或目录 */
  public async deleteMany(paths: string[]): Promise<PCSFileManagerResponse> {
    if (paths.length === 0) {
      throw new TypeError('paths must not be empty');
    }
    return this.fileManager('delete', {
      async: '1',
      filelist: JSON.stringify(paths.map((path) => this.resolve(path))),
    });
  }

  /**
   * 离线下载
   *
   * @deprecated
   *
   * @param source_url
   * @param save_path
   * @returns
   */

  public async fetch(source_url: string, save_path: string): Promise<unknown> {
    return this.requestData<unknown>({
      method: 'get',
      url: '/pcs/services/cloud_dl',
      params: {
        method: 'add_task',
        access_token: this.token,
        save_path: this.resolve(save_path),
        source_url,
      },
    });
  }

  /**
   * 下载指定的文件
   *
   * @param path
   * @param local
   * @returns
   */
  public async download(path: string, local: string): Promise<void> {
    const meta = await this.fileMeta(path);
    const metas = await this.fileMetas([meta.fs_id], { dlink: true });
    const item = metas.list?.[0];
    if (item === undefined) {
      throw new Error(`file not found: ${path}`);
    }
    if (item.errno !== undefined && item.errno !== 0) {
      throw new Error(`errno ${item.errno}`);
    }
    if (item.dlink === undefined || item.dlink === '') {
      throw new Error(`no download link for ${path}`);
    }

    const dlink = new URL(item.dlink);
    dlink.searchParams.set('access_token', this.token);
    fs.mkdirSync(dirname(local), { recursive: true });
    const { data, headers } = await this.axios.get<Readable>(dlink.toString(), {
      responseType: 'stream',
      timeout: 0,
      headers: {
        'User-Agent': 'pan.baidu.com',
      },
    });

    const totalLength = Number(headers['content-length']);
    const progressBar =
      process.stdout.isTTY === true && Number.isFinite(totalLength) && totalLength > 0
        ? new Progress(' downloading [:bar] :rate/bps :percent :etas', {
            complete: '=',
            incomplete: ' ',
            width: 40,
            total: totalLength,
          })
        : undefined;

    const writer = fs.createWriteStream(local);
    const finished = pipeline(data, writer);
    data.on('data', (chunk: Buffer) => {
      progressBar?.tick(chunk.length);
    });

    try {
      await finished;
    } catch (error) {
      fs.rmSync(local, { force: true });
      throw error;
    }
  }

  private async postMultipart(options: {
    hostname: string;
    requestPath: string;
    filename: string;
    localPath: string;
    start?: number;
    endExclusive?: number;
    showProgress: boolean;
  }): Promise<unknown> {
    const fileStat = fs.statSync(options.localPath);
    const start = options.start ?? 0;
    const endExclusive = options.endExclusive ?? fileStat.size;
    const partSize = endExclusive - start;
    const boundaryKey = randomBytes(16).toString('hex');
    const payload = `--${boundaryKey}\r\nContent-Type: text/plain\r\nContent-Disposition: form-data; name="file"; filename="${options.filename.replace(/["\r\n]/gu, '_')}"\r\n\r\n`;
    const enddata = `\r\n--${boundaryKey}--`;
    const contentLength = Buffer.byteLength(payload) + Buffer.byteLength(enddata) + partSize;
    const progressBar =
      options.showProgress && process.stdout.isTTY === true
        ? new Progress('[:bar] :rate/bps :percent :etas', {
            complete: '=',
            incomplete: ' ',
            width: 40,
            total: partSize,
          })
        : undefined;

    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (fn: () => void) => {
        if (settled) {
          return;
        }
        settled = true;
        fn();
      };
      const req = https.request(
        {
          hostname: options.hostname,
          method: 'POST',
          path: options.requestPath,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
          });
          res.on('end', () => {
            try {
              const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
              if (res.statusCode !== undefined && res.statusCode >= 400) {
                throw new Error(`upload failed: ${uploadErrorMessage(body, res.statusCode)}`);
              }
              settle(() => {
                resolve(body);
              });
            } catch (err) {
              settle(() => {
                reject(err instanceof Error ? err : new Error(String(err)));
              });
            }
          });
          res.on('error', (err) => {
            settle(() => {
              reject(err);
            });
          });
        },
      );

      req.on('error', (err) => {
        settle(() => {
          reject(err);
        });
      });

      req.setHeader('Content-Type', `multipart/form-data; boundary=${boundaryKey}`);
      req.setHeader('Content-Length', contentLength);
      req.write(payload);

      const isFullRange = start === 0 && endExclusive === fileStat.size;
      const fileStream = isFullRange
        ? fs.createReadStream(options.localPath)
        : fs.createReadStream(options.localPath, { start, end: endExclusive - 1 });
      fileStream.on('error', (err) => {
        req.destroy();
        settle(() => {
          reject(err);
        });
      });
      fileStream.pipe(req, { end: false });
      fileStream.on('end', () => {
        req.end(enddata);
      });
      fileStream.on('data', (chunk: Buffer) => {
        progressBar?.tick(chunk.length);
      });
    });
  }

  /** 单步上传（小文件） */
  public async upload(localPath: string, path: string, ondup = 'overwrite', type?: string): Promise<PCSUploadResponse> {
    const query = new URLSearchParams({
      method: 'upload',
      access_token: this.token,
      path: this.resolve(path),
      ondup,
    });
    if (type !== undefined && type !== '') {
      query.set('type', type);
    }
    const body = await this.postMultipart({
      hostname: 'pcs.baidu.com',
      requestPath: `/rest/2.0/pcs/file?${query.toString()}`,
      filename: path,
      localPath,
      showProgress: true,
    });
    if (!isUploadResponse(body)) {
      throw new Error('Unexpected upload response');
    }
    return body;
  }

  /** 预上传（三步上传第一步） */
  public async precreate(
    path: string,
    size: number,
    blockList: string[],
    options: { rtype?: PCSRtype } = {},
  ): Promise<PCSPrecreateResponse> {
    if (blockList.length === 0) {
      throw new TypeError('blockList must not be empty');
    }
    const body: Record<string, string> = {
      path: this.resolve(path),
      size: String(size),
      isdir: '0',
      autoinit: '1',
      block_list: JSON.stringify(blockList),
    };
    if (options.rtype !== undefined) {
      body.rtype = String(options.rtype);
    }
    const data = await this.requestData<PCSPrecreateResponse>({
      method: 'post',
      url: '/xpan/file',
      baseURL: XPAN_BASE_URL,
      params: { method: 'precreate', access_token: this.token },
      data: new URLSearchParams(body),
    });
    return ensureOk(data);
  }

  /** 分片上传（三步上传第二步） */
  public async sliceUpload(
    path: string,
    uploadid: string,
    partseq: number,
    localPath: string,
    start: number,
    endExclusive: number,
  ): Promise<PCSSliceUploadResponse> {
    const query = new URLSearchParams({
      method: 'upload',
      type: 'tmpfile',
      path: this.resolve(path),
      uploadid,
      partseq: String(partseq),
      access_token: this.token,
    });
    const body = await this.postMultipart({
      hostname: 'd.pcs.baidu.com',
      requestPath: `/rest/2.0/pcs/superfile2?${query.toString()}`,
      filename: path,
      localPath,
      start,
      endExclusive,
      showProgress: false,
    });
    if (!isSliceUploadResponse(body)) {
      throw new Error('Unexpected slice upload response');
    }
    return body;
  }

  /** 创建文件（三步上传第三步，合并已上传分片） */
  public async createFile(
    path: string,
    size: number,
    uploadid: string,
    blockList: string[],
    options: { rtype?: PCSRtype } = {},
  ): Promise<PCSUploadCreateResponse> {
    if (blockList.length === 0) {
      throw new TypeError('blockList must not be empty');
    }
    const body: Record<string, string> = {
      path: this.resolve(path),
      size: String(size),
      isdir: '0',
      uploadid,
      block_list: JSON.stringify(blockList),
    };
    if (options.rtype !== undefined) {
      body.rtype = String(options.rtype);
    }
    const data = await this.requestData<PCSUploadCreateResponse>({
      method: 'post',
      url: '/xpan/file',
      baseURL: XPAN_BASE_URL,
      params: { method: 'create', access_token: this.token },
      data: new URLSearchParams(body),
    });
    return ensureOk(data);
  }

  /**
   * 分片上传
   *
   * @param path
   * @param param
   * @returns
   */
  public async createSuperFile(path: string, param: object): Promise<unknown> {
    return this.requestData<unknown>({
      method: 'get',
      url: '/pcs/file',
      params: {
        method: 'createsuperfile',
        access_token: this.token,
        path: this.resolve(path),
        param: JSON.stringify(param),
      },
    });
  }

  /** 按关键词搜索文件 */
  public async search(key: string, options: PCSSearchOptions = {}): Promise<PCSSearchResponse> {
    if (key.trim() === '') {
      throw new TypeError('search key must not be empty');
    }
    if ([...key].length > 30) {
      throw new RangeError('search key must be at most 30 characters');
    }

    const params: Record<string, string | number> = {
      method: 'search',
      access_token: this.token,
      key,
      // num is fixed by the platform and cannot be changed by callers
      num: 500,
      recursion: options.recursion === false ? 0 : 1,
    };
    if (options.dir !== undefined && options.dir !== '') {
      params.dir = this.resolve(options.dir);
    }
    if (options.category !== undefined) {
      params.category = options.category;
    }
    if (options.web === true) {
      params.web = 1;
    }

    const data = await this.requestData<PCSSearchResponse>({
      method: 'get',
      url: '/xpan/file',
      baseURL: XPAN_BASE_URL,
      params,
    });
    return ensureOk(data);
  }

  /** 语义搜索（自然语言） */
  public async uniSearch(query: string, options: PCSSemanticSearchOptions = {}): Promise<PCSSemanticSearchResponse> {
    if (query.trim() === '') {
      throw new TypeError('query must not be empty');
    }
    const params: Record<string, string | number> = {
      query,
      scene: 'mcpserver',
      access_token: this.token,
      dir: JSON.stringify((options.dirs ?? ['/']).map((dir) => this.resolve(dir))),
      search_type: options.searchType ?? 2,
    };
    if (options.categories !== undefined) {
      params.category = JSON.stringify(options.categories);
    }
    if (options.num !== undefined) {
      params.num = options.num;
    }
    if (options.sources !== undefined) {
      params.sources = JSON.stringify(options.sources);
    }
    const data = await this.requestData<RawUniSearchResponse>({
      method: 'post',
      url: '/xpan/unisearch',
      baseURL: 'https://pan.baidu.com',
      params,
      data: {},
      headers: {
        'Content-Type': 'application/json',
      },
    });
    const errno = data.errno ?? data.error_no;
    const errmsg = data.errmsg ?? data.error_msg;
    if (errno !== undefined && errno !== 0) {
      throw new PCSApiError(errno, errmsg ?? '');
    }
    const list = data.list ?? (data.data ?? []).flatMap((group) => group.list ?? []);
    return { errno: errno ?? 0, errmsg, list, request_id: data.request_id };
  }

  /** 按分类获取文件列表 */
  public async categoryList(
    category: string | number,
    options: PCSCategoryListOptions = {},
  ): Promise<PCSCategoryListResponse> {
    const params: Record<string, string | number> = {
      method: 'categorylist',
      access_token: this.token,
      category: String(category),
      recursion: options.recursion === false ? 0 : 1,
    };
    if (options.parentPath !== undefined) {
      params.parent_path = this.resolve(options.parentPath);
    }
    if (options.showDir === true) {
      params.show_dir = 1;
    }
    if (options.ext !== undefined) {
      params.ext = options.ext;
    }
    if (options.start !== undefined) {
      params.start = options.start;
    }
    if (options.limit !== undefined) {
      params.limit = options.limit;
    }
    if (options.order !== undefined) {
      params.order = options.order;
    }
    if (options.desc !== undefined) {
      params.desc = options.desc ? 1 : 0;
    }

    const data = await this.requestData<PCSCategoryListResponse>({
      method: 'get',
      url: '/xpan/multimedia',
      baseURL: XPAN_BASE_URL,
      params,
    });
    const result = ensureOk(data);
    return { ...result, list: result.list ?? [] };
  }

  /** 获取分类文件数量统计 */
  public async categoryInfo(
    category: string | number,
    options: { parentPath?: string; recursion?: boolean } = {},
  ): Promise<PCSCategoryInfoResponse> {
    const params: Record<string, string | number> = {
      access_token: this.token,
      category: String(category),
      recursion: options.recursion === false ? 0 : 1,
    };
    if (options.parentPath !== undefined) {
      params.parent_path = this.resolve(options.parentPath);
    }
    const data = await this.requestData<PCSCategoryInfoResponse>({
      method: 'get',
      url: '/api/categoryinfo',
      baseURL: 'https://pan.baidu.com',
      params,
    });
    return ensureOk(data);
  }

  /** 创建文件夹 */
  public async mkdir(path: string, options: { rtype?: number } = {}): Promise<PCSMkdirResponse> {
    const body: Record<string, string> = { path: this.resolve(path), isdir: '1' };
    if (options.rtype !== undefined) {
      body.rtype = String(options.rtype);
    }
    const data = await this.requestData<PCSMkdirResponse>({
      method: 'post',
      url: '/xpan/file',
      baseURL: XPAN_BASE_URL,
      params: { method: 'create', access_token: this.token },
      data: new URLSearchParams(body),
    });
    return ensureOk(data);
  }

  /** 移动文件或目录 */
  public async move(path: string, dest: string, options: PCSMoveCopyOptions = {}): Promise<PCSFileManagerResponse> {
    return this.fileManager('move', this.buildMoveCopyBody(path, dest, options));
  }

  /** 复制文件或目录 */
  public async copy(path: string, dest: string, options: PCSMoveCopyOptions = {}): Promise<PCSFileManagerResponse> {
    return this.fileManager('copy', this.buildMoveCopyBody(path, dest, options));
  }

  /** 重命名文件或目录 */
  public async rename(path: string, newname: string, options: PCSRenameOptions = {}): Promise<PCSFileManagerResponse> {
    return this.fileManager('rename', {
      async: String(options.async ?? 1),
      filelist: JSON.stringify([{ path: this.resolve(path), newname }]),
    });
  }

  private buildMoveCopyBody(path: string, dest: string, options: PCSMoveCopyOptions): Record<string, string> {
    const item: Record<string, string> = { path: this.resolve(path), dest: this.resolve(dest) };
    if (options.newname !== undefined) {
      item.newname = options.newname;
    }
    const body: Record<string, string> = {
      async: String(options.async ?? 1),
      filelist: JSON.stringify([item]),
    };
    if (options.ondup !== undefined) {
      body.ondup = options.ondup;
    }
    return body;
  }

  private async fileManager(
    opera: 'move' | 'copy' | 'rename' | 'delete',
    body: Record<string, string>,
  ): Promise<PCSFileManagerResponse> {
    const data = await this.requestData<PCSFileManagerResponse>({
      method: 'post',
      url: '/xpan/file',
      baseURL: XPAN_BASE_URL,
      params: { method: 'filemanager', opera, access_token: this.token },
      data: new URLSearchParams(body),
    });
    const result = ensureOk(data);
    // Top-level errno=0 only means the batch was accepted; each item carries its own errno.
    const failed = result.info?.find((item) => item.errno !== 0);
    if (failed !== undefined) {
      throw new Error(`file operation failed for ${failed.path}: errno ${failed.errno}`);
    }
    return result;
  }

  public resolve(path: string): string {
    const inRoot = path === this.rootdir || path.startsWith(`${this.rootdir}/`);
    const resolved = inRoot ? join(path) : join(this.rootdir, path);
    return resolved.length > 1 && resolved.endsWith('/') ? resolved.slice(0, -1) : resolved;
  }

  public normalize(path: string): string {
    return relative(this.rootdir, path);
  }
}
