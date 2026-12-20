import open from 'open';

export async function openBrowser(url: string, opener: (target: string) => Promise<unknown> = open): Promise<boolean> {
  try {
    await opener(url);
    return true;
  } catch {
    return false;
  }
}
