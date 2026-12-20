/**
 * Baidu PCS API types.
 */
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

export interface PCSQuotaResponse {
  quota: number;
  used: number;
}

export interface QuotaApiResponse extends PCSApiErrorData {
  total: number;
  used: number;
  free?: number;
  expire?: boolean;
}

export interface PCSMetaResponse {
  list: [PCSMeta];
  request_id: number;
}

interface PCSListFile {
  server_filename: string;
  server_ctime: number;
  server_mtime: number;
  size: number;
  isdir: 0 | 1;
  path: string;
}

export interface PCSListResponse {
  errno?: number;
  errmsg?: string;
  list: PCSListFile[];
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

export type OndupStrategy = 'fail' | 'newcopy' | 'overwrite' | 'skip';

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

export interface RawUniSearchResponse {
  errno?: number;
  errmsg?: string;
  error_no?: number;
  error_msg?: string;
  list?: PCSXpanFile[];
  data?: Array<{ source?: number; list?: PCSXpanFile[] }>;
  request_id?: number | string;
}

export interface PCSApiErrorData {
  errno?: number;
  errmsg?: string;
}
