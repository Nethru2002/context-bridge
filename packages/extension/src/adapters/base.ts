export type Role = "user" | "assistant" | "system";

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  timestamp: number;
}

export interface PlatformAdapter {
  isCompatible(url: string): boolean;
  extractMessages(): Promise<ChatMessage[]>;
  injectPrompt(prompt: string): Promise<boolean>;
}