import { promises as fs } from 'node:fs';
import path from 'node:path';

/**
 * 读取并解析 JSON 文件
 * @template T 预期的返回类型
 */
export async function readJSON<T = unknown>(filePath: string): Promise<T> {
  try {
    const content = await fs.readFile(filePath, 'utf8');

    // JSON.parse 返回 any，这里将其断言为 T
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion
    return JSON.parse(content) as T;
  } catch (error) {
    // 处理文件不存在的情况 (Node.js 原生错误通常带有 code)
    // 使用类型守卫处理特定的系统错误
    if (error instanceof Error && (error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`文件不存在: ${filePath}`, { cause: error });
    }

    if (error instanceof SyntaxError) {
      throw new Error(`JSON 格式错误: ${error.message}`, { cause: error });
    }

    throw error;
  }
}

/**
 * 异步写入 JSON 文件
 *
 * @param {string} filePath    JSON 文件路径
 * @param {any} data    要写入的数据
 * @returns
 */
export async function writeJSON(filePath: string, data: unknown): Promise<void> {
  try {
    const dir = path.dirname(filePath);
    await fs.mkdir(dir, { recursive: true });

    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`写入文件失败: ${error.message}`, { cause: error });
    }
  }
}
