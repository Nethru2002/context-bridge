import { exec, execSync } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

export class SystemClipboard {
  private static readonly PLATFORM = process.platform;

  public static async read(): Promise<string> {
    try {
      if (this.PLATFORM === "darwin") {
        const { stdout } = await execAsync("pbpaste");
        return stdout;
      }
      if (this.PLATFORM === "win32") {
        const { stdout } = await execAsync("powershell.exe -NoProfile -Command Get-Clipboard");
        return stdout;
      }
      const { stdout } = await execAsync("xclip -selection clipboard -o");
      return stdout;
    } catch {
      return "";
    }
  }

  public static async write(content: string): Promise<boolean> {
    try {
      if (this.PLATFORM === "darwin") {
        const proc = exec("pbcopy");
        proc.stdin?.write(content);
        proc.stdin?.end();
        return true;
      }
      if (this.PLATFORM === "win32") {
        const escaped = content.replace(/"/g, '""');
        execSync(`powershell.exe -NoProfile -Command "Set-Clipboard -Value @'\n${escaped}\n'@"`);
        return true;
      }
      const proc = exec("xclip -selection clipboard -in");
      proc.stdin?.write(content);
      proc.stdin?.end();
      return true;
    } catch {
      return false;
    }
  }
}