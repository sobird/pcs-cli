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

import axios, { type AxiosInstance } from 'axios';
import Progress from 'progress';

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
  request_id: number;
  used: number;
  file_tag: number;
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
  list: PcsFile[];
  request_id: number;
}

interface PCSDeleteResponse {
  request_id: number;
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

function isUploadResponse(value: unknown): value is PCSUploadResponse {
  return typeof value === 'object' && value !== null && 'md5' in value;
}

export class PCSClient {
  public get rootdir(): string {
    return join('/apps', this.name);
  }

  protected axios: AxiosInstance;

  constructor(
    public readonly name: string,
    public readonly token: string,
  ) {
    this.axios = axios.create({
      timeout: 10000,
      baseURL: 'https://pcs.baidu.com/rest/2.0',
    });
  }

  /**
   * 获取用户信息（用访问令牌获取用户资料）
   *
   * @param accessToken
   */

  public async userInfo(): Promise<OAuthUserInfo> {
    const { data } = await axios.get<OAuthUserInfo>('https://pan.baidu.com/rest/2.0/xpan/nas', {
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
    const { data } = await this.axios.get<PCSQuotaResponse>('/pcs/quota', {
      params: {
        method: 'info',
        access_token: this.token,
      },
    });
    return data;
  }

  /**
   * 查询文件信息
   *
   * @param access_token
   * @param path
   * @returns
   */
  public async meta(path: string): Promise<PCSMetaResponse> {
    const { data } = await this.axios.get<PCSMetaResponse>('/pcs/file', {
      params: {
        method: 'meta',
        access_token: this.token,
        path: this.resolve(path),
      },
    });

    return data;
  }

  /**
   * 获取文件列表
   *
   * @param path
   * @returns
   */
  public async list(path: string): Promise<PCSListResponse> {
    const { data } = await this.axios.get<PCSListResponse>('/pcs/file', {
      params: {
        method: 'list',
        access_token: this.token,
        path: this.resolve(path),
      },
    });
    return data;
  }

  /** 删除文件 */
  public async delete(path: string): Promise<PCSDeleteResponse> {
    const { data } = await this.axios.get<PCSDeleteResponse>('/pcs/file', {
      params: {
        method: 'delete',
        access_token: this.token,
        path: this.resolve(path),
      },
    });
    return data;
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
    const { data } = await this.axios.get<unknown>('/pcs/services/cloud_dl', {
      params: {
        method: 'add_task',
        access_token: this.token,
        save_path: this.resolve(save_path),
        source_url,
      },
    });
    return data;
  }

  /**
   * 下载指定的文件
   *
   * @param path
   * @param local
   * @returns
   */
  public async download(path: string, local: string): Promise<void> {
    fs.mkdirSync(dirname(local), { recursive: true });
    const { data, headers } = await this.axios.get<Readable>('/pcs/file', {
      params: {
        method: 'download',
        access_token: this.token,
        path: this.resolve(path),
      },
      responseType: 'stream',
      timeout: 0,
    });

    const totalLength = Number(headers['content-length']);
    const progressBar =
      Number.isFinite(totalLength) && totalLength > 0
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

  /** 上传文件 */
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
    const uploadPath = `/rest/2.0/pcs/file?${query.toString()}`;
    const fileStat = fs.statSync(localPath);
    const boundaryKey = randomBytes(16).toString('hex');
    const payload = `--${boundaryKey}\r\nContent-Type: text/plain\r\nContent-Disposition: form-data; name="file"; filename="${path.replace(/["\r\n]/gu, '_')}"\r\n\r\n`;
    const enddata = `\r\n--${boundaryKey}--`;
    const contentLength = Buffer.byteLength(payload) + Buffer.byteLength(enddata) + fileStat.size;
    const progressBar = new Progress('[:bar] :rate/bps :percent :etas', {
      complete: '=',
      incomplete: ' ',
      width: 40,
      total: fileStat.size,
    });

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
          hostname: 'pcs.baidu.com',
          method: 'POST',
          path: uploadPath,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
          });
          res.on('end', () => {
            try {
              const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
              if (!isUploadResponse(body)) {
                throw new Error('Unexpected upload response');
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

      const fileStream = fs.createReadStream(localPath);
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
        progressBar.tick(chunk.length);
      });
    });
  }

  /**
   * 分片上传
   *
   * @param path
   * @param param
   * @returns
   */
  public async createSuperFile(path: string, param: object): Promise<unknown> {
    const { data } = await this.axios.get<unknown>('/pcs/file', {
      params: {
        method: 'createsuperfile',
        access_token: this.token,
        path: this.resolve(path),
        param: JSON.stringify(param),
      },
    });
    return data;
  }

  public resolve(path: string): string {
    return join(this.rootdir, path);
  }

  public normalize(path: string): string {
    return relative(this.rootdir, path);
  }
}
