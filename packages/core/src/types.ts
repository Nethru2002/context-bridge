export type Role = "user" | "assistant" | "system";
export type HandoverMode = "smart" | "full";

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  timestamp: number;
}

export interface ExtractedCodeBlock {
  language: string;
  code: string;
}

export interface HandoverContext {
  primaryObjective: string;
  constraintsAndDecisions: string[];
  activeArtifacts: ExtractedCodeBlock[];
  recentExchanges: ChatMessage[];
  pendingNextStep: string;
}

export interface TargetPlatformDescriptor {
  id: string;
  name: string;
  url: string;
  matches: string[];
}