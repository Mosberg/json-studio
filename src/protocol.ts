export type WorkerRequest =
  | { id: number; task: "format" | "repair" | "sort"; text: string }
  | { id: number; task: "explore"; text: string; maxNodes: number };

export interface ExplorerNode {
  id: number;
  parentId: number | null;
  depth: number;
  label: string;
  type: string;
  summary: string;
  offset: number;
  length: number;
  pointer: string;
}

export interface WorkerResponse {
  id: number;
  result?: string | { nodes: ExplorerNode[]; truncated: boolean };
  error?: string;
}
