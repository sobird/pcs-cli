import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import { dirname } from 'node:path';
import { join as posixJoin, normalize as posixNormalize, relative as posixRelative } from 'node:path/posix';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios';

import { createProgress } from '../../utils/progress';
import { PCSApiError, type RetryOptions, withRetry } from '../../utils/retry';
import {
  axiosErrorCode,
  ensureOk,
  isSliceUploadResponse,
  isUploadResponse,
  parseResponseData,
  uploadErrorMessage,
  XPAN_BASE_URL,
} from './helpers';
import type {
  OAuthUserInfo,
  PCSQuotaResponse,
  QuotaApiResponse,
  PCSFileMetaResponse,
  PCSFileMetaItem,
  PCSListOptions,
  PCSListResponse,
  PCSListAllOptions,
  PCSListAllResponse,
  PCSXpanFile,
  PCSMediaListType,
  PCSMediaListOptions,
  PCSMediaListResponse,
  PCSFileManagerResponse,
  PCSMoveCopyOptions,
  PCSRenameOptions,
  PCSUploadResponse,
  PCSRtype,
  PCSPrecreateResponse,
  PCSSliceUploadResponse,
  PCSUploadCreateResponse,
  PCSSearchOptions,
  PCSSearchResponse,
  PCSSemanticSearchOptions,
  PCSSemanticSearchResponse,
  RawUniSearchResponse,
  PCSMkdirResponse,
  PCSCategoryListOptions,
  PCSCategoryListResponse,
  PCSCategoryInfoResponse,
} from './types';

const UPLOAD_TIMEOUT_MS = 60_000;

export class PCSClient {
  public get rootdir(): string {
    return posixJoin('/apps', this.name);
  }

  protected axios: AxiosInstance;
  private readonly uploadAgent: https.Agent;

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
    this.uploadAgent = new https.Agent({ keepAlive: true });
  }

  private async requestData<T>(config: AxiosRequestConfig, options: { retry?: boolean } = {}): Promise<T> {
    const execute = async (): Promise<T> => {
      const response = await this.axios.request<T>(config);
      return ensureOk(response.data);
    };
    // POST mutations are not idempotent, so only GET (or explicitly retryable reads) are retried.
    const method = (config.method ?? 'get').toLowerCase();
    const shouldRetry = options.retry ?? method === 'get';
    if (!shouldRetry) {
      return execute();
    }
    return withRetry(execute, this.retryOptions);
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

    return data;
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
    const result = data;
    const response: PCSQuotaResponse = { quota: result.total, used: result.used };
    if (result.free !== undefined) {
      response.free = result.free;
    }
    if (result.expire !== undefined) {
      response.expire = result.expire;
    }
    return response;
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
    const result = data;
    const item = result.list?.[0];
    if (item === undefined) {
      throw new Error(`file not found: ${path}`);
    }
    if (item.errno !== undefined && item.errno !== 0) {
      throw new Error(`errno ${item.errno}`);
    }
    return item;
  }

  /** 判断文件或目录是否存在（meta 仅支持文件，目录返回 31301 也视为存在） */
  public async exists(path: string): Promise<boolean> {
    try {
      await this.fileMeta(path);
      return true;
    } catch (error) {
      if (error instanceof PCSApiError && error.errno === -9) {
        return false;
      }
      const code = axiosErrorCode(error);
      if (code === 31066) {
        return false;
      }
      if (code === 31301) {
        return true;
      }
      throw error;
    }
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
    return data;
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
    const result = data;
    return { ...result, list: result.list ?? [] };
  }

  /** 自动翻页列出目录全部条目（按 start/limit 累加，上限 maxPages 页） */
  public async listDirAll(
    path: string,
    options: Omit<PCSListOptions, 'start' | 'limit'> & { limit?: number; maxPages?: number } = {},
  ): Promise<PCSListResponse> {
    const pageSize = Math.min(Math.max(options.limit ?? 1000, 1), 1000);
    const maxPages = options.maxPages ?? 50;
    const all: PCSListResponse['list'] = [];
    let start = 0;

    for (let page = 0; page < maxPages; page += 1) {
      // oxlint-disable-next-line no-await-in-loop
      const result = await this.list(path, { ...options, start, limit: pageSize });
      all.push(...result.list);
      if (result.list.length < pageSize) {
        return { ...result, list: all };
      }
      start += pageSize;
    }

    throw new Error(`list for ${path} exceeded ${maxPages} pages; increase maxPages to fetch more`);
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
    const result = data;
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

    throw new Error(`listall for ${path} exceeded ${maxPages} pages; increase maxPages to fetch more`);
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
    const result = data;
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
   * 下载指定的文件
   *
   * @param path
   * @param local
   * @returns
   */
  public async download(path: string, local: string, options: { fsId?: number; md5?: string } = {}): Promise<void> {
    const fsId = options.fsId ?? (await this.fileMeta(path)).fs_id;
    const metas = await this.fileMetas([fsId], { dlink: true });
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
    const progressBar = createProgress(totalLength, 'Downloading');
    const tempLocal = `${local}.pcs-${process.pid}-${randomBytes(4).toString('hex')}.part`;

    const writer = fs.createWriteStream(tempLocal);
    const finished = pipeline(data, writer);
    const hash = createHash('md5');
    data.on('data', (chunk: Buffer) => {
      progressBar?.advance(chunk.length);
      hash.update(chunk);
    });

    try {
      await finished;
      const md5Candidate = options.md5 ?? item.md5;
      const expectedMd5 =
        typeof md5Candidate === 'string' && /^[a-f0-9]{32}$/iu.test(md5Candidate) ? md5Candidate.toLowerCase() : '';
      if (expectedMd5 !== '') {
        const actualMd5 = hash.digest('hex');
        if (actualMd5 !== expectedMd5) {
          throw new Error(`MD5 mismatch for ${path}: expected ${expectedMd5}, got ${actualMd5}`);
        }
      }
      fs.renameSync(tempLocal, local);
      progressBar?.stop();
    } catch (error) {
      progressBar?.error();
      try {
        fs.rmSync(tempLocal, { force: true });
      } catch {
        // Ignore cleanup failures so the original error is not masked.
      }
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
    const progressBar = options.showProgress ? createProgress(partSize, `Uploading ${options.filename}`) : undefined;

    return new Promise((resolve, reject) => {
      let settled = false;
      let fileStream: ReturnType<typeof fs.createReadStream> | undefined;
      const settle = (fn: () => void) => {
        if (settled) {
          return;
        }
        settled = true;
        fn();
      };
      const fail = (error: unknown) => {
        settle(() => {
          progressBar?.error();
          reject(error instanceof Error ? error : new Error(String(error)));
        });
      };
      const succeed = (body: unknown) => {
        settle(() => {
          progressBar?.stop();
          resolve(body);
        });
      };

      const req = https.request(
        {
          hostname: options.hostname,
          method: 'POST',
          path: options.requestPath,
          timeout: UPLOAD_TIMEOUT_MS,
          agent: this.uploadAgent,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
          });
          res.on('end', () => {
            const statusCode = res.statusCode ?? 0;
            let body: unknown;
            try {
              body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            } catch {
              fail(new Error(`upload failed: invalid JSON response (HTTP ${statusCode})`));
              return;
            }
            if (statusCode >= 400) {
              fail(new Error(`upload failed: ${uploadErrorMessage(body, statusCode)}`));
              return;
            }
            succeed(body);
          });
          res.on('error', (err) => {
            fail(err);
          });
        },
      );

      req.on('timeout', () => {
        req.destroy(new Error(`upload timed out after ${UPLOAD_TIMEOUT_MS / 1000}s`));
      });
      req.on('error', (err) => {
        fileStream?.destroy();
        fail(err);
      });

      req.setHeader('Content-Type', `multipart/form-data; boundary=${boundaryKey}`);
      req.setHeader('Content-Length', contentLength);
      req.write(payload);

      const isFullRange = start === 0 && endExclusive === fileStat.size;
      fileStream = isFullRange
        ? fs.createReadStream(options.localPath)
        : fs.createReadStream(options.localPath, { start, end: endExclusive - 1 });
      fileStream.on('error', (err) => {
        req.destroy();
        fail(err);
      });
      fileStream.pipe(req, { end: false });
      fileStream.on('end', () => {
        req.end(enddata);
      });
      fileStream.on('data', (chunk: Buffer) => {
        progressBar?.advance(chunk.length);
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
    return data;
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
    return data;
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
    return data;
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
    const data = await this.requestData<RawUniSearchResponse>(
      {
        method: 'post',
        url: '/xpan/unisearch',
        baseURL: 'https://pan.baidu.com',
        params,
        data: {},
        headers: {
          'Content-Type': 'application/json',
        },
      },
      { retry: true },
    );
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
    const result = data;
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
    return data;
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
    return data;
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
    const result = data;
    // Top-level errno=0 only means the batch was accepted; each item carries its own errno.
    const failed = result.info?.find((item) => item.errno !== 0);
    if (failed !== undefined) {
      throw new Error(`file operation failed for ${failed.path}: errno ${failed.errno}`);
    }
    return result;
  }

  public resolve(path: string): string {
    const inRoot = path === this.rootdir || path.startsWith(`${this.rootdir}/`);
    const resolved = inRoot
      ? posixNormalize(path)
      : posixJoin(this.rootdir, posixNormalize(path.startsWith('/') ? `.${path}` : path));
    const trimmed = resolved.length > 1 && resolved.endsWith('/') ? resolved.slice(0, -1) : resolved;
    if (trimmed !== this.rootdir && !trimmed.startsWith(`${this.rootdir}/`)) {
      throw new Error(`path is outside the app root: ${path}`);
    }
    return trimmed;
  }

  public normalize(path: string): string {
    return posixRelative(this.rootdir, path);
  }
}
