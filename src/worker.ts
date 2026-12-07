import { parentPort } from "node:worker_threads";
import {
  applyEdits,
  format,
  parseTree,
  type Node as JsonNode,
  type ParseError
} from "jsonc-parser";
import { jsonrepair } from "jsonrepair";
import type { ExplorerNode, WorkerRequest, WorkerResponse } from "./protocol";

if (!parentPort) {
  throw new Error("JSON Studio worker must run in a worker thread.");
}

parentPort.on("message", (request: WorkerRequest) => {
  const response: WorkerResponse = { id: request.id };

  try {
    switch (request.task) {
      case "format":
        response.result = formatDocument(request.text);
        break;
      case "repair":
        response.result = repairDocument(request.text);
        break;
      case "sort":
        response.result = sortKeys(request.text);
        break;
      case "explore":
        response.result = exploreDocument(request.text, request.maxNodes);
        break;
    }
  } catch (error) {
    response.error = error instanceof Error ? error.message : String(error);
  }

  parentPort?.postMessage(response);
});

function parseDocument(text: string): JsonNode {
  const errors: ParseError[] = [];
  const root = parseTree(text, errors, { allowTrailingComma: true });

  if (!root || errors.length > 0) {
    const offset = errors[0]?.offset;
    throw new Error(
      offset === undefined
        ? "The document does not contain a JSON value."
        : `Invalid JSON near character ${offset + 1}.`
    );
  }

  return root;
}

function formatDocument(text: string): string {
  const original = parseDocument(text);
  const formatted = applyEdits(
    text,
    format(text, undefined, { insertSpaces: true, tabSize: 2 })
  );
  const formattedRoot = parseDocument(formatted);
  if (structuralSignature(original, text) !== structuralSignature(formattedRoot, formatted)) {
    throw new Error("Formatting changed the document structure; the original was preserved.");
  }
  return formatted;
}

function structuralSignature(node: JsonNode, text: string): string {
  if (node.type === "object") {
    const properties = (node.children ?? []).map((property) => {
      const key = property.children?.[0];
      const value = property.children?.[1];
      if (!key || !value) {
        throw new Error("Unable to verify an incomplete JSON object.");
      }
      return `[${text.slice(key.offset, key.offset + key.length)},${structuralSignature(value, text)}]`;
    });
    return `object(${properties.join(",")})`;
  }
  if (node.type === "array") {
    return `array(${(node.children ?? []).map((child) => structuralSignature(child, text)).join(",")})`;
  }
  return `${node.type}(${text.slice(node.offset, node.offset + node.length)})`;
}

function repairDocument(text: string): string {
  if (containsCommentSyntax(text)) {
    throw new Error(
      "Repair cannot preserve JSONC comments. Use Format Document to keep comments."
    );
  }

  const repaired = jsonrepair(text);
  JSON.parse(repaired);
  return repaired;
}

function containsCommentSyntax(text: string): boolean {
  let quote: "\"" | "'" | "`" | undefined;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quote) {
      if (character === "\\") {
        index += 1;
      } else if (character === quote) {
        quote = undefined;
      }
      continue;
    }

    if (character === "\"" || character === "'" || character === "`") {
      quote = character;
    } else if (
      character === "/" &&
      (text[index + 1] === "/" || text[index + 1] === "*")
    ) {
      return true;
    }
  }

  return false;
}

function sortKeys(text: string): string {
  const root = parseDocument(text);
  try {
    JSON.parse(text);
  } catch {
    throw new Error("Key sorting requires strict JSON; comments and JSONC syntax are not changed.");
  }

  return serializeSorted(root, text, 0) + "\n";
}

function serializeSorted(node: JsonNode, text: string, depth: number): string {
  const indentation = "  ".repeat(depth);
  const childIndentation = "  ".repeat(depth + 1);

  if (node.type === "object") {
    const properties = (node.children ?? []).slice().sort((left, right) => {
      const leftKey = left.children?.[0]?.value;
      const rightKey = right.children?.[0]?.value;
      const leftText = String(leftKey);
      const rightText = String(rightKey);
      return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
    });

    if (properties.length === 0) {
      return "{}";
    }

    const entries = properties.map((property) => {
      const key = property.children?.[0];
      const value = property.children?.[1];
      if (!key || !value) {
        throw new Error("Unable to sort an incomplete JSON object.");
      }
      const rawKey = text.slice(key.offset, key.offset + key.length);
      return `${childIndentation}${rawKey}: ${serializeSorted(value, text, depth + 1)}`;
    });

    return `{\n${entries.join(",\n")}\n${indentation}}`;
  }

  if (node.type === "array") {
    const items = node.children ?? [];
    if (items.length === 0) {
      return "[]";
    }

    return `[\n${items
      .map((item) => `${childIndentation}${serializeSorted(item, text, depth + 1)}`)
      .join(",\n")}\n${indentation}]`;
  }

  return text.slice(node.offset, node.offset + node.length);
}

function exploreDocument(text: string, maxNodes: number): {
  nodes: ExplorerNode[];
  truncated: boolean;
} {
  const root = parseDocument(text);
  const nodes: ExplorerNode[] = [];
  let truncated = false;

  const visit = (
    node: JsonNode,
    parentId: number | null,
    depth: number,
    label: string,
    path: Array<string | number>
  ): void => {
    if (nodes.length >= maxNodes) {
      truncated = true;
      return;
    }

    const id = nodes.length;
    nodes.push({
      id,
      parentId,
      depth,
      label,
      type: node.type,
      summary: summarize(node, text),
      offset: node.offset,
      length: node.length,
      pointer: path.map(escapePointerSegment).map((part) => `/${part}`).join("")
    });

    if (node.type === "object") {
      for (const property of node.children ?? []) {
        if (truncated) {
          break;
        }
        const key = property.children?.[0];
        const value = property.children?.[1];
        if (key && value) {
          visit(value, id, depth + 1, String(key.value), [...path, String(key.value)]);
        }
      }
    } else if (node.type === "array") {
      for (let index = 0; index < (node.children?.length ?? 0); index += 1) {
        if (truncated) {
          break;
        }
        const child = node.children?.[index];
        if (child) {
          visit(child, id, depth + 1, `[${index}]`, [...path, index]);
        }
      }
    }
  };

  visit(root, null, 0, "$", []);
  return { nodes, truncated };
}

function summarize(node: JsonNode, text: string): string {
  if (node.type === "object") {
    return `{${node.children?.length ?? 0} properties}`;
  }
  if (node.type === "array") {
    return `[${node.children?.length ?? 0} items]`;
  }

  const raw = text.slice(node.offset, node.offset + node.length).replace(/\s+/g, " ");
  return raw.length > 100 ? `${raw.slice(0, 97)}...` : raw;
}

function escapePointerSegment(segment: string | number): string {
  return String(segment).replace(/~/g, "~0").replace(/\//g, "~1");
}
